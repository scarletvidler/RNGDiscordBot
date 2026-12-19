import assert from "node:assert/strict";
import { test } from "node:test";
import { getSupabaseAdmin } from "../../../supabase/client.ts";
import { canGuildUseLerche } from "../../../bot/modules/canGuildUseLerche.ts";
import { executeCommandSafely } from "../../../bot/events/interactionCreate/executeCommand.ts";
import { ensureCommandPermissions } from "../../../bot/events/interactionCreate/permissions.ts";
import messageEvent from "../../../bot/events/messageCreate/index.event.ts";
import { handleTtsMessage } from "../../../bot/events/messageCreate/tts.ts";
import togglePrefix from "../../../bot/commands/toggle-t-prefix.ts";
import grantSubscription from "../../../bot/commands/super-admin/sa-grant-subscription.ts";
import grantLifetimeFeatures from "../../../bot/commands/super-admin/sa-grant-lifetime-features.ts";
import type {
  BotCommand,
  ExtendedClient,
  TTSInput,
} from "../../../bot/types.ts";
import type { ChatInputCommandInteraction, Message } from "discord.js";
import { Collection, MessageFlags } from "discord.js";
import speak from "../../../bot/commands/t.ts";
import privacy from "../../../bot/commands/privacy.ts";
import ClientInstance from "../../../bot/modules/ClientInstance.ts";
import { TTSInstance } from "../../../bot/modules/tts/TTSInstance.ts";
import {
  freeGuild,
  liteGuild,
  starterGuild,
  basicGuild,
  plusGuild,
} from "../../../bot/iam/policies.ts";
import { ensureVotingAccess } from "../../../bot/events/messageCreate/votingAccess.ts";
import { getTopGgApi } from "../../../bot/modules/topGg.ts";
import isValidTTS from "../../../bot/modules/tts/isValidTTS.ts";

test("guild votes unlock all members for the policy interval and survive a reload", async (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const env = {
    DEV_MODE: process.env.DEV_MODE,
    TOPGG_TOKEN: process.env.TOPGG_TOKEN,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  };
  Object.assign(process.env, {
    TOPGG_TOKEN: "test-vote-token",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SECRET_KEY: "test-secret",
  });
  delete process.env.DEV_MODE;
  t.after(() => {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const votes = new Map<string, string>();
  let writes = 0;
  t.mock.method(getSupabaseAdmin()!, "from", (table: string) => {
    assert.equal(table, "guilds");
    let id = "";
    let update: { last_tts_vote_at: string } | undefined;
    const query = {
      select: () => query,
      eq: (key: string, value: string) => {
        assert.equal(key, "id");
        id = value;
        return query;
      },
      update: (value: { last_tts_vote_at: string }) => {
        update = value;
        return query;
      },
      or: (filter: string) => {
        assert.match(filter, /last_tts_vote_at.lt/);
        return query;
      },
      abortSignal: () => {
        if (update) {
          writes++;
          votes.set(id, update.last_tts_vote_at);
          return Promise.resolve({ error: null });
        }
        return {
          single: async () => ({
            data: { last_tts_vote_at: votes.get(id) ?? null },
            error: null,
          }),
        };
      },
    };
    return query;
  });
  let checks = 0;
  let vote: { votedAt: Date } | null = null;
  let fail = false;
  t.mock.method(getTopGgApi()!, "getVote", async () => {
    checks++;
    if (fail) throw new Error("Top.gg unavailable");
    return vote;
  });
  const replies: unknown[] = [];
  const message = {
    author: { id: "first" },
    client: { user: { id: "100" } },
    reply: async (reply: unknown) => {
      replies.push(reply);
    },
  } as unknown as TTSInput;
  const guild = {
    id: "500",
    policy: freeGuild,
    settings: { logging: { message_count: 0 } },
  } as ExtendedClient["installedGuilds"][number];
  for (const count of [0, 9]) {
    guild.settings.logging.message_count = count;
    assert.equal(await ensureVotingAccess(message, guild), true);
  }
  assert.equal(checks, 0);
  assert.equal(writes, 0);
  guild.settings.logging.message_count = 10;
  assert.equal(await ensureVotingAccess(message, guild), false);
  assert.match(JSON.stringify(replies.at(-1)), /24 hours/);
  vote = { votedAt: new Date(now) };
  assert.equal(await ensureVotingAccess(message, guild), true);
  assert.equal(writes, 1);
  const before = checks;
  message.author = { id: "second" } as TTSInput["author"];
  vote = null;
  assert.equal(await ensureVotingAccess(message, { ...guild }), true);
  assert.equal(
    checks,
    before,
    "another member reuses persisted server vote without API lookup",
  );
  assert.equal(
    await ensureVotingAccess(message, { ...guild, id: "501" }),
    false,
    "different server remains locked",
  );
  votes.set("500", new Date(Date.now() - 25 * 3600000).toISOString());
  assert.equal(await ensureVotingAccess(message, guild), false);
  for (const [policy, hours, duration] of [
    [liteGuild, 24, /24 hours/],
    [starterGuild, 48, /48 hours/],
    [basicGuild, 168, /7 days/],
  ] as const) {
    guild.policy = policy;
    votes.set("500", new Date(now - hours * 3600000 + 1).toISOString());
    assert.equal(await ensureVotingAccess(message, guild), true);
    votes.set("500", new Date(now - hours * 3600000).toISOString());
    assert.equal(await ensureVotingAccess(message, guild), false);
    assert.match(JSON.stringify(replies.at(-1)), duration);
  }
  guild.policy = plusGuild;
  assert.equal(await ensureVotingAccess(message, guild), true);
  guild.policy = freeGuild;
  const checksBeforeDevelopmentMode = checks;
  for (const value of ["true", "TRUE", " True "]) {
    process.env.DEV_MODE = value;
    assert.equal(await ensureVotingAccess(message, guild), true);
  }
  assert.equal(checks, checksBeforeDevelopmentMode);
  for (const value of ["false", "FALSE", "", "yes"]) {
    process.env.DEV_MODE = value;
    assert.equal(await ensureVotingAccess(message, guild), false);
  }
  process.env.DEV_MODE = "false";
  fail = true;
  assert.equal(await ensureVotingAccess(message, guild), false);
  assert.match(JSON.stringify(replies.at(-1)), /couldn't verify/);
});

test("listening channels and /t enforce guild isolation, roles and IAM length before speech", async (t) => {
  const previousGuilds = ClientInstance.installedGuilds;
  const env = {
    CLIENT_ID: process.env.CLIENT_ID,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    DEV_MODE: process.env.DEV_MODE,
  };
  Object.assign(process.env, {
    CLIENT_ID: "100",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SECRET_KEY: "test-secret",
    DEV_MODE: "true",
  });
  t.after(() => {
    ClientInstance.installedGuilds = previousGuilds;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(getSupabaseAdmin()!, "rpc", (name: string) => ({
    abortSignal: async () => ({
      data:
        name === "monetization_get_guild_policy"
          ? {
              application_id: "100",
              guild_id: "500",
              policy_name: "freeGuild",
              expires_at: null,
            }
          : {
              id: "500",
              token_limit: 5000,
              token_total_usage: 0,
              reserved_tokens: 0,
              has_active_subscription: false,
            },
      error: null,
    }),
  }));
  const guild = {
    id: "500",
    policy: freeGuild,
    users: [],
    settings: {
      tts: {
        setup_completed_at: "2026-12-01",
        room_prefix_enabled: false,
        tts_channel_ids: ["600", "601"],
        tts_channel_name: "tts",
        listen_role_id: "700",
      },
      logging: {},
    },
  } as unknown as ExtendedClient["installedGuilds"][number];
  ClientInstance.installedGuilds = [guild];
  const replies: string[] = [];
  let text = "Hello everyone";
  const roles = new Collection<string, { name: string }>();
  const interaction = {
    id: "900",
    guildId: "500",
    channelId: "600",
    guild: { id: "500" },
    channel: { id: "600" },
    user: { id: "800", username: "speaker" },
    member: {
      id: "800",
      roles: { cache: roles },
      voice: { channelId: "650", channel: { id: "650" } },
    },
    inCachedGuild: () => true,
    reply: async (reply: { content: string }) => replies.push(reply.content),
    deferReply: async () => {},
    editReply: async (reply: string | { content: string }) => {
      replies.push(typeof reply === "string" ? reply : reply.content);
      return { edit: async () => assert.fail("Use the interaction webhook") };
    },
    options: { getString: () => text },
  };
  const client = {
    installedGuilds: [guild],
    users: { cache: new Collection() },
    activeVoiceConnections: new Map(),
  } as unknown as ExtendedClient;
  let runs = 0;
  const create = t.mock.method(
    TTSInstance,
    "create",
    async (input: TTSInput) => {
      assert.equal(
        input.id,
        interaction.id,
        "token reservation uses the interaction's unique ID",
      );
      assert.equal(input.author.id, "800");
      assert.equal(input.content, text);
      assert.equal(input.commandInteraction, interaction);
      return {
        run: async () => {
          runs++;
        },
      } as TTSInstance;
    },
  );
  const execute = () =>
    speak.execute(
      interaction as unknown as ChatInputCommandInteraction,
      client,
      guild,
    );
  const message = {
    id: "901",
    guildId: "500",
    guild: interaction.guild,
    channel: { id: "600", name: "tts" },
    author: interaction.user,
    member: interaction.member,
    content: text,
    pinned: false,
  } as unknown as TTSInput;
  await assert.rejects(isValidTTS(message), /role required/);
  roles.set("700", { name: "Speaker" });
  for (const id of ["600", "601"]) {
    message.channel.id = id;
    assert.equal(await isValidTTS(message), true);
  }
  message.channel.id = "602";
  assert.equal(
    await isValidTTS(message),
    false,
    "matching names do not override configured IDs",
  );
  message.channel.id = "600";
  message.guildId = "501";
  assert.equal(
    await isValidTTS(message),
    false,
    "another guild cannot use this list",
  );
  message.guildId = "500";
  guild.settings.tts.tts_channel_ids = [];
  assert.equal(
    await isValidTTS(message),
    false,
    "an empty list listens nowhere",
  );
  guild.settings.tts.tts_channel_ids = null;
  assert.equal(
    await isValidTTS(message),
    true,
    "older name-only settings still work",
  );
  roles.clear();
  await execute();
  assert.match(replies.pop()!, /enable.*room mode/);
  guild.settings.tts.room_prefix_enabled = true;
  assert.equal(
    await isValidTTS(message),
    false,
    "room mode ignores ordinary messages",
  );
  await execute();
  assert.match(replies.pop()!, /role required/);
  roles.set("700", { name: "Speaker" });
  text = "skip this LiGnOrE";
  await execute();
  assert.match(replies.pop()!, /skipped/);
  text = "a".repeat(301);
  await execute();
  assert.match(replies.pop()!, /maximum length of 300/);
  assert.equal(runs, 0);
  text = "Hello everyone";
  await execute();
  assert.equal(runs, 1);

  // The command posts the text, then TTS must recheck room isolation.
  create.mock.restore();
  replies.length = 0;
  guild.settings.tts.replies_enabled = false;
  t.mock.method(TTSInstance.prototype, "_canRunTTS", async () => {
    client.activeVoiceConnections.set("500", {
      currentChannel: { id: "651" },
    } as never);
    return true;
  });
  await execute();
  assert.match(replies[0], /Hello everyone/);
  assert.match(replies.at(-1)!, /another voice channel/);
  assert.equal(replies.length, 2);

  client.activeVoiceConnections.clear();
  guild.settings.tts.room_prefix_enabled = false;
  guild.settings.tts.tts_channel_ids = ["600"];
  t.mock.method(getSupabaseAdmin()!, "from", () => ({
    upsert: (changes: object) => ({
      select: () => ({
        single: async () => ({ data: { ...guild.settings.tts, ...changes } }),
      }),
    }),
  }));
  const toggle = () =>
    togglePrefix.execute(
      interaction as unknown as ChatInputCommandInteraction,
      client,
      guild,
    );
  const spoken: string[] = [];
  t.mock.method(
    TTSInstance,
    "create",
    async (input: TTSInput) =>
      ({
        run: async () => {
          spoken.push(input.content);
        },
      }) as TTSInstance,
  );
  const send = (content: string, id = "602") => {
    message.channel.id = id;
    return handleTtsMessage({ ...message, content, channelId: id }, client);
  };

  await send("/t disabled");
  await toggle();
  await execute();
  assert.match(replies.at(-1)!, /normal message/);
  for (const content of [
    "ordinary",
    "/tts hello",
    "/t",
    "/t hello LiGnOrE",
    "/t " + "x".repeat(301),
  ]) {
    await send(content);
  }
  await send("LIGNORE this", "600");
  roles.clear();
  await send("/t no role");
  roles.set("700", { name: "Speaker" });
  await send("ordinary", "600");
  await send("/t only once", "600");
  await send("/t " + "x".repeat(300));
  guild.settings.tts.room_prefix_enabled = true;
  await send("room mode", "600");
  await send("/t room mode");
  await toggle();
  await send("/t disabled again");
  assert.deepEqual(spoken, [
    "ordinary",
    "only once",
    "x".repeat(300),
    "room mode",
  ]);
});

test("a listener outside voice gets a join prompt unless confirmations are off", async () => {
  const sent: string[] = [];
  const edits: string[] = [];
  const guild = {
    settings: { tts: { replies_enabled: true } },
  } as unknown as ExtendedClient["installedGuilds"][number];
  const input = {
    guild: {
      members: {
        me: {
          permissions: { toArray: () => [] },
          permissionsIn: () => ({
            toArray: () => [
              "ViewChannel",
              "SendMessages",
              "ReadMessageHistory",
              "EmbedLinks",
              "AttachFiles",
            ],
          }),
        },
      },
    },
    channel: {
      send: async (text: string) => {
        sent.push(text);
        return { edit: async (update: string) => edits.push(update) };
      },
    },
    member: { voice: { channel: null, channelId: null } },
  } as unknown as TTSInput;
  const run = async () =>
    (await TTSInstance.create(input, guild, ClientInstance)).run();
  await run();
  assert.equal(sent.length, 1);
  assert.match(edits[0], /join a voice channel/i);
  guild.settings.tts.replies_enabled = false;
  await run();
  assert.equal(sent.length, 1);
  assert.equal(edits.length, 1);
});

for (const lifetime of [false, true]) {
  const grantCommand = lifetime ? grantLifetimeFeatures : grantSubscription;
  test(`${lifetime ? "Lifetime features" : "Manual subscriptions"} require the owner and support guild, and refresh the recipient`, async (t) => {
    const env = {
      CLIENT_ID: process.env.CLIENT_ID,
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    };
    Object.assign(process.env, {
      CLIENT_ID: "100",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "test-secret",
    });
    t.after(() => {
      for (const [key, value] of Object.entries(env)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    const db = getSupabaseAdmin()!;
    const calls: string[] = [];
    const endsAt = new Date(Date.now() + 86400000).toISOString();
    t.mock.method(db, "rpc", (name: string, args: unknown) => {
      calls.push(name);
      if (name === "monetization_grant_manual_plan") {
        assert.deepEqual(args, {
          app: "100",
          guild: "500",
          actor: "1001",
          operation: "123",
          settings: {
            policy_name: "plusGuild",
            quantity: 100000,
            rollover_months: 1,
            features: [
              "emotion_tags",
              "voice_selection",
              "higher_voice_modules",
            ],
          },
        });
      }
      if (name === "monetization_grant_lifetime_features") {
        assert.deepEqual(args, { app: "100", guild: "500", actor: "1001" });
      }
      const data =
        name === "monetization_grant_manual_plan"
          ? {
              guild_id: "500",
              policy_name: "plusGuild",
              quantity: 100000,
              ends_at: endsAt,
            }
          : name === "monetization_get_guild_policy"
            ? {
                application_id: "100",
                guild_id: "500",
                policy_name: "plusGuild",
                expires_at: lifetime ? null : endsAt,
              }
            : {
                id: "500",
                has_active_subscription: !lifetime,
                token_limit: lifetime ? 6000 : 100000,
                token_total_usage: 0,
                reserved_tokens: 0,
              };
      return { abortSignal: async () => ({ data, error: null }) };
    });
    const guild = {
      id: "500",
      policy: [],
      settings: { logging: {} },
    } as unknown as ExtendedClient["installedGuilds"][number];
    const client = {
      ownerId: "1001",
      installedGuilds: [guild],
    } as ExtendedClient;
    const replies: string[] = [];
    const interaction = {
      id: "123",
      guildId: "1179157503766962176",
      user: { id: "1002" },
      deferReply: async () => {},
      editReply: async (text: string) => {
        replies.push(text);
      },
      options: {
        getString: (name: string) =>
          name === "guild_id" ? "500" : "plusGuild",
      },
    };
    const execute = () =>
      grantCommand.execute(
        interaction as unknown as ChatInputCommandInteraction,
        client,
        guild,
      );
    await execute();
    assert.equal(calls.length, 0);
    interaction.user.id = "1001";
    interaction.guildId = "500";
    await execute();
    assert.equal(calls.length, 0);
    interaction.guildId = "1179157503766962176";
    await execute();
    assert.equal(
      calls.filter(
        (name) =>
          name ===
          (lifetime
            ? "monetization_grant_lifetime_features"
            : "monetization_grant_manual_plan"),
      ).length,
      1,
    );
    assert.equal(guild.has_active_subscription, !lifetime);
    assert.equal(guild.policy, plusGuild);
    assert.equal(guild.settings.logging.token_limit, lifetime ? 6000 : 100000);
    assert.match(
      replies.at(-1)!,
      lifetime
        ? /Legacy Supporter.*no tokens or subscription/
        : /Granted.*plusGuild/,
    );
    if (lifetime)
      assert.deepEqual(calls, [
        "monetization_grant_lifetime_features",
        "monetization_get_guild_token_state",
        "monetization_get_guild_policy",
      ]);
  });
}

test("owner permission override leaves the command free to reply and remains opt-in", async (t) => {
  const previousOverride = process.env.ADMIN_OVERRIDE;
  const previousOwner = process.env.ROSIE_ID;
  t.after(() => {
    if (previousOverride === undefined) delete process.env.ADMIN_OVERRIDE;
    else process.env.ADMIN_OVERRIDE = previousOverride;
    if (previousOwner === undefined) delete process.env.ROSIE_ID;
    else process.env.ROSIE_ID = previousOwner;
  });
  process.env.ADMIN_OVERRIDE = "true";
  process.env.ROSIE_ID = "owner";
  let replies = 0;
  const member = { id: "owner" };
  const interaction = {
    member,
    memberPermissions: { has: () => false },
    reply: async () => {
      replies++;
    },
    editReply: async () => {
      throw new Error("No initial reply exists");
    },
  } as unknown as ChatInputCommandInteraction;
  const command = {
    requirements: { userPermissions: ["Administrator"] },
  } as BotCommand;

  assert.equal(await ensureCommandPermissions(interaction, command), true);
  assert.equal(replies, 0);
  member.id = "other-user";
  assert.equal(await ensureCommandPermissions(interaction, command), false);
  member.id = "owner";
  process.env.ADMIN_OVERRIDE = "false";
  assert.equal(await ensureCommandPermissions(interaction, command), false);
  assert.equal(replies, 2);
});

test("fresh guild bans block commands/messages, disconnect voice, and allow unbans", async (t) => {
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-secret";
  const db = getSupabaseAdmin()!;
  const originalFrom = db.from;
  let banned = true;
  let failure: Error | null = null;
  db.from = ((table: string) => {
    assert.equal(table, "guilds");
    return {
      select(column: string) {
        assert.equal(column, "is_banned");
        return {
          eq(key: string, id: string) {
            assert.equal(key, "id");
            assert.equal(id, "guild");
            return {
              maybeSingle: async () => ({
                data: { is_banned: banned },
                error: failure,
              }),
            };
          },
        };
      },
    };
  }) as unknown as typeof db.from;
  t.after(() => {
    db.from = originalFrom;
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = oldKey;
  });
  let destroyed = 0;
  const guild = { id: "guild", is_banned: false };
  const client = {
    installedGuilds: [guild],
    activeVoiceConnections: new Map([
      [
        "guild",
        {
          destroy: async (options: unknown) => {
            assert.deepEqual(options, {
              destroyConnection: true,
              playDisconnectSound: false,
            });
            destroyed++;
          },
        },
      ],
    ]),
  } as unknown as ExtendedClient;
  let executed = 0;
  const replies: unknown[] = [];
  const interaction = {
    client,
    guildId: "guild",
    reply: async (reply: unknown) => {
      replies.push(reply);
    },
  } as unknown as ChatInputCommandInteraction;
  const command = {
    execute: async () => {
      executed++;
    },
  } as unknown as BotCommand;
  await executeCommandSafely(interaction, command, client);
  assert.equal(executed, 0);
  assert.equal(replies.length, 1);
  assert.equal(guild.is_banned, true);
  // No channel/permissions/TTS members: reaching downstream message processing would throw.
  let channelAccessed = false;
  await messageEvent.execute(
    {
      author: { bot: false },
      inGuild: () => true,
      guildId: "guild",
      get channel() {
        channelAccessed = true;
        throw new Error("Banned message reached downstream processing");
      },
    } as unknown as Message,
    client,
  );
  assert.equal(destroyed, 2);
  assert.equal(channelAccessed, false);
  banned = false;
  await executeCommandSafely(interaction, command, client);
  assert.equal(executed, 1);
  assert.equal(guild.is_banned, false);
  failure = new Error("Database unavailable");
  await assert.rejects(canGuildUseLerche(interaction), /Database unavailable/);
  await executeCommandSafely(interaction, command, client);
  assert.equal(executed, 1);

  failure = null;
  client.installedGuilds = [];
  replies.length = 0;
  await executeCommandSafely(interaction, command, client);
  assert.equal(executed, 1);
  assert.equal(replies.length, 1);
  // Privacy requests remain reachable without service access or a working DB.
  failure = new Error("Database unavailable");
  await executeCommandSafely(
    { ...interaction, commandName: "privacy" } as ChatInputCommandInteraction,
    privacy,
    client,
  );
  assert.equal(replies.length, 2);
  const reply = replies[1] as { content: string; flags: number };
  assert.equal(
    reply.content,
    "[Read the privacy policy](https://www.lerche.app/privacy)",
  );
  assert.equal(
    reply.flags,
    MessageFlags.Ephemeral | MessageFlags.SuppressEmbeds,
  );
  assert.equal(executed, 1);
});
