import assert from "node:assert/strict";
import { test } from "node:test";
import { getSupabaseAdmin } from "../../../supabase/client.ts";
import { canGuildUseLerche } from "../../../bot/modules/canGuildUseLerche.ts";
import { executeCommandSafely } from "../../../bot/events/interactionCreate/executeCommand.ts";
import { ensureCommandPermissions } from "../../../bot/events/interactionCreate/permissions.ts";
import messageEvent from "../../../bot/events/messageCreate/index.event.ts";
import grantSubscription from "../../../bot/commands/super-admin/sa-grant-subscription.ts";
import type { BotCommand, ExtendedClient } from "../../../bot/types.ts";
import type { ChatInputCommandInteraction, Message } from "discord.js";

test("manual subscriptions require the owner and support guild, and refresh the recipient", async (t) => {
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
          quantity: 70000,
          rollover_months: 1,
          features: ["emotion_tags", "voice_selection", "higher_voice_modules"],
        },
      });
    }
    const data =
      name === "monetization_grant_manual_plan"
        ? {
            guild_id: "500",
            policy_name: "plusGuild",
            quantity: 70000,
            ends_at: endsAt,
          }
        : name === "monetization_get_guild_policy"
          ? {
              application_id: "100",
              guild_id: "500",
              policy_name: "plusGuild",
              expires_at: endsAt,
            }
          : {
              id: "500",
              has_active_subscription: true,
              token_limit: 70000,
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
      getString: (name: string) => (name === "guild_id" ? "500" : "plusGuild"),
    },
  };
  const execute = () =>
    grantSubscription.execute(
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
    calls.filter((name) => name === "monetization_grant_manual_plan").length,
    1,
  );
  assert.equal(guild.has_active_subscription, true);
  assert.ok(guild.policy.length > 0);
  assert.match(replies.at(-1)!, /Granted.*plusGuild/);
});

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
});
