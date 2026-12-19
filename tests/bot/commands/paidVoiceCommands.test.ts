import assert from "node:assert/strict";
import test from "node:test";
import { ChannelType, Collection } from "discord.js";
import { installer } from "../../../bot/modules/installer.ts";
import defaultVoice from "../../../bot/commands/config-default-voice.ts";
import personalVoice from "../../../bot/commands/personal-set-my-voice.ts";
import configureChannels from "../../../bot/commands/config-channel-name.ts";
import ElevenLabs from "../../../bot/modules/ElevenLabs.ts";
import FishAudio from "../../../bot/modules/FishAudio.ts";
import { getSupabaseAdmin } from "../../../supabase/client.ts";
import {
  freeGuild,
  liteGuild,
  starterGuild,
  basicGuild,
  plusGuild,
} from "../../../bot/iam/policies.ts";
import {
  can,
  useEmotionTags,
  selectVoice,
} from "../../../bot/iam/permissions.ts";
import { autocompleteVoiceModels } from "../../../bot/modules/autocompleteVoiceModels.ts";

test("voice dropdowns follow guild policy and exclude unintegrated models", async () => {
  let choices: { name: string; value: string }[] = [];
  const interaction = {
    commandName: "config-default-voice",
    options: { getFocused: () => "" },
    respond: async (values: typeof choices) => {
      choices = values;
    },
  };
  const guild = { policy: freeGuild };
  const suggest = () =>
    autocompleteVoiceModels(
      interaction as unknown as Parameters<typeof autocompleteVoiceModels>[0],
      guild as Parameters<typeof autocompleteVoiceModels>[1],
    );
  await suggest();
  assert.deepEqual(choices.map((choice) => choice.value).sort(), [
    "elevenlabs:eleven_flash_v2_5",
    "elevenlabs:eleven_v3",
  ]);
  assert.equal(can(guild, useEmotionTags), false);
  assert.equal(can(guild, selectVoice), false);
  for (const policy of [liteGuild, starterGuild]) {
    guild.policy = policy;
    await suggest();
    assert.deepEqual(choices.map((choice) => choice.value).sort(), [
      "elevenlabs:eleven_flash_v2_5",
      "elevenlabs:eleven_v3",
      "fish:s2.1-pro",
    ]);
    assert.equal(can(guild, selectVoice), false);
    assert.equal(can(guild, useEmotionTags), false);
  }
  const allModels = [
    "elevenlabs:eleven_flash_v2_5",
    "elevenlabs:eleven_v3",
    "elevenlabs:eleven_v4",
    "fish:drama-3",
    "fish:s2.1-pro",
  ];
  guild.policy = basicGuild;
  assert.equal(can(guild, selectVoice), true);
  assert.equal(can(guild, useEmotionTags), true);
  for (const command of ["config-default-voice", "personal-set-my-voice"]) {
    interaction.commandName = command;
    await suggest();
    assert.deepEqual(choices.map((choice) => choice.value).sort(), allModels);
  }
  guild.policy = freeGuild;
  interaction.commandName = "personal-set-my-voice";
  await suggest();
  assert.equal(choices.length, 0);
  guild.policy = [
    ...plusGuild,
    { permission: "modules", moduleIds: ["fish:s3-pro"] },
  ];
  await suggest();
  assert.deepEqual(choices.map((choice) => choice.value).sort(), allModels);
  guild.policy = [];
  await suggest();
  assert.equal(choices.length, 0);
});

test("voice commands resolve copied models while enforcing package access before provider calls or writes", async (t) => {
  const oldApp = process.env.CLIENT_ID;
  process.env.CLIENT_ID = "100";
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-secret";
  t.after(() => {
    if (oldApp === undefined) delete process.env.CLIENT_ID;
    else process.env.CLIENT_ID = oldApp;
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = oldKey;
  });
  const db = getSupabaseAdmin()!;
  let deferred = false;
  let policyName = "freeGuild";
  t.mock.method(db, "rpc", (name: string) => {
    assert.equal(deferred, true, "acknowledge before database refresh");
    assert.ok(
      [
        "monetization_get_guild_token_state",
        "monetization_get_guild_policy",
      ].includes(name),
    );
    return {
      abortSignal: async () => ({
        data:
          name === "monetization_get_guild_token_state"
            ? {
                id: "500",
                token_limit: 100,
                token_total_usage: 0,
                reserved_tokens: 0,
                has_active_subscription: false,
              }
            : {
                application_id: "100",
                guild_id: "500",
                policy_name: policyName,
                expires_at: null,
              },
        error: null,
      }),
    };
  });

  let allowWrite = false;
  const writes: Record<string, unknown>[] = [];
  t.mock.method(db, "from", (table: string) => {
    assert.equal(allowWrite, true, "denied commands must not write settings");
    assert.ok(["guild_voices", "guild_tts_settings"].includes(table));
    return {
      upsert: (row: Record<string, unknown>) => {
        writes.push(row);
        return {
          select: () => ({ single: async () => ({ data: row, error: null }) }),
        };
      },
    };
  });
  t.mock.method(ElevenLabs, "getInstance", () => {
    throw new Error("Unexpected provider call");
  });
  t.mock.method(FishAudio, "getInstance", () => {
    assert.equal(allowWrite, true, "denied commands must not call providers");
    return { ensureVoiceAvailable: async (id: string) => id };
  });
  let selectedModel = "elevenlabs:eleven_v4";
  const replies: string[] = [];
  const interaction = {
    applicationId: "100",
    guildId: "500",
    user: { id: "600" },
    deferReply: async () => {
      deferred = true;
    },
    editReply: async (text: string) => {
      replies.push(text);
    },
    options: {
      getString: (name: string) =>
        name === "voice-id" ? "custom-voice" : selectedModel,
    },
  };
  const execute = (command: typeof defaultVoice) => {
    deferred = false;
    return command.execute(
      interaction as unknown as Parameters<typeof command.execute>[0],
      {} as Parameters<typeof command.execute>[1],
      {
        id: "500",
        users: [],
        policy: freeGuild,
        settings: { logging: {} },
      } as unknown as Parameters<typeof command.execute>[2],
    );
  };
  await execute(defaultVoice);
  assert.match(replies.at(-1)!, /not included in this server's package/);
  selectedModel = "elevenlabs:eleven_v3";
  await execute(defaultVoice);
  assert.match(replies.at(-1)!, /voice selection/);
  await execute(personalVoice);
  assert.match(replies.at(-1)!, /voice selection/);

  policyName = "starterGuild";
  for (const command of [defaultVoice, personalVoice]) {
    selectedModel = "Fish Audio Drama 3";
    await execute(command);
    assert.match(
      replies.at(-1)!,
      command === defaultVoice ? /not included/ : /voice selection/,
    );
    selectedModel = "not a model";
    await execute(command);
    assert.match(replies.at(-1)!, /not supported/);
  }

  policyName = "plusGuild";
  for (const command of [defaultVoice, personalVoice]) {
    selectedModel = "ElevenLabs v4 Turbo";
    await execute(command);
    assert.match(
      replies.at(-1)!,
      command === defaultVoice ? /not included/ : /unavailable/,
    );
  }
  allowWrite = true;
  for (const command of [defaultVoice, personalVoice]) {
    for (const [plan, input] of [
      ["basicGuild", " Fish Audio Drama 3 "],
      ["plusGuild", "FISH:DRAMA-3"],
    ]) {
      policyName = plan;
      selectedModel = input;
      const previousWrites = writes.length;
      await execute(command);
      assert.equal(writes.length, previousWrites + 1);
      const saved = writes.at(-1)!;
      assert.equal(saved.tts_model ?? saved.voice_provider, "fish:drama-3");
      assert.equal(saved.guild_id, "500");
    }
  }
});

test("setup requires consent, saves only authorized channel lists and rolls back only created channels", async (t) => {
  const previousEnv = {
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
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const db = getSupabaseAdmin()!;
  let reads = 0;
  const writes: Record<string, unknown>[] = [];
  let failSave = false;
  t.mock.method(db, "rpc", (name: string) => {
    reads++;
    return {
      abortSignal: async () => ({
        data:
          name === "monetization_get_guild_token_state"
            ? {
                id: "500",
                token_limit: 100,
                token_total_usage: 0,
                has_active_subscription: false,
              }
            : {
                application_id: "100",
                guild_id: "500",
                policy_name: "freeGuild",
                expires_at: null,
              },
        error: null,
      }),
    };
  });
  t.mock.method(db, "from", (table: string) => {
    assert.equal(table, "guild_tts_settings");
    return {
      upsert: (settings: Record<string, unknown>) => {
        writes.push(settings);
        return {
          select: () => ({
            single: async () => ({
              data: settings,
              error: failSave ? new Error("save failed") : null,
            }),
          }),
        };
      },
    };
  });
  const eleven = t.mock.method(ElevenLabs, "getInstance", () => {
    throw new Error("Unexpected provider call");
  });
  const fish = t.mock.method(FishAudio, "getInstance", () => {
    throw new Error("Unexpected provider call");
  });
  t.mock.method(console, "error", () => {});

  const run = async (
    steps: string[],
    options: {
      existingUpdates?: boolean;
      failSave?: boolean;
      blockedChannel?: string;
      fixPermissionsOnRetry?: boolean;
      configure?: boolean;
      admin?: boolean;
    } = {},
  ) => {
    failSave = options.failSave ?? false;
    const deleted: string[] = [];
    const created: string[] = [];
    const channel = (
      id: string,
      name: string,
      type = ChannelType.GuildText,
    ) => ({
      id,
      name,
      type,
      delete: async () => {
        deleted.push(id);
      },
    });
    const channels = new Collection<string, ReturnType<typeof channel>>();
    channels.set("text", channel("text", "tts"));
    channels.set("voice", channel("voice", "General", ChannelType.GuildVoice));
    if (options.existingUpdates)
      channels.set("existing", channel("existing", "lerche-updates"));
    const permissions = {
      toArray: () => [
        "ViewChannel",
        "SendMessages",
        "ReadMessageHistory",
        "EmbedLinks",
        "ManageChannels",
      ],
    };
    let channelReads = 0;
    let blockedChannel = options.blockedChannel;
    const guild = {
      id: "500",
      roles: { cache: new Map() },
      members: {
        me: {
          id: "bot",
          permissions,
          permissionsIn: (target: { id: string }) =>
            target.id === blockedChannel ? { toArray: () => [] } : permissions,
        },
        fetchMe: async () => {
          if (options.fixPermissionsOnRetry) blockedChannel = undefined;
        },
        fetch: async () => ({
          permissions: { has: () => options.admin !== false },
        }),
      },
      channels: {
        fetch: async (id?: string) => {
          channelReads++;
          return id ? channels.get(id) : channels;
        },
        create: async ({ name }: { name: string }) => {
          const result = channel(`new-${created.length}`, name);
          channels.set(result.id, result);
          created.push(result.id);
          return result;
        },
      },
    };
    const replies: string[] = [];
    const interaction = {
      id: "install",
      guildId: guild.id,
      user: { id: "admin", tag: "admin" },
      guild,
      reply: async () => {},
      deferReply: async () => {},
      editReply: async (
        reply: string | { content?: string; components?: unknown[] },
      ) => {
        replies.push(typeof reply === "string" ? reply : (reply.content ?? ""));
        return interaction.fetchReply();
      },
      fetchReply: async () => ({
        awaitMessageComponent: async ({
          filter,
        }: {
          filter: (component: unknown) => boolean;
        }) => {
          const step = steps.shift();
          assert.ok(step, "unexpected additional setup step");
          const [suffix, value] = step.split("=");
          const component = {
            customId: options.configure
              ? "tts-channels:install"
              : `tts-install:install:${suffix}`,
            user: interaction.user,
            values: value?.split(",") ?? [],
            isButton: () => !value,
            isStringSelectMenu: () => Boolean(value),
            isChannelSelectMenu: () => suffix === "channel",
            deferUpdate: async () => {},
          };
          assert.equal(filter(component), true);
          return component;
        },
      }),
    };
    const runtime = {
      id: guild.id,
      policy: freeGuild,
      settings: {
        logging: {},
        tts: {
          tts_channel_ids: ["text"],
          updates_channel_id: options.existingUpdates ? "existing" : null,
        },
      },
    };
    if (options.configure) {
      await configureChannels.execute(
        interaction as unknown as Parameters<
          typeof configureChannels.execute
        >[0],
        {} as Parameters<typeof configureChannels.execute>[1],
        runtime as unknown as Parameters<typeof configureChannels.execute>[2],
      );
    } else
      await installer(
        {} as Parameters<typeof installer>[0],
        interaction as unknown as Parameters<typeof installer>[1],
        guild as unknown as Parameters<typeof installer>[2],
        runtime as unknown as Parameters<typeof installer>[3],
      );
    assert.equal(steps.length, 0);
    return { deleted, created, channelReads, replies };
  };

  const refused = await run(["age:no"]);
  assert.equal(reads, 0);
  assert.equal(writes.length, 0);
  assert.equal(refused.channelReads, 0);
  assert.deepEqual(refused.created, []);
  assert.match(refused.replies.at(-1)!, /cancelled/);

  const success = await run([
    "age:yes",
    "everyone",
    "mode=prefix",
    "updates:yes",
    "model=elevenlabs:eleven_v3",
    "default-voice:yes",
    "confirm",
  ]);
  assert.equal(writes.at(-1)!.tts_model, "elevenlabs:eleven_v3");
  assert.equal(writes.at(-1)!.default_voice_id, "cgSgspJ2msm6clMCkdW9");
  assert.deepEqual(success.created, ["new-0"]);
  assert.deepEqual(success.deleted, []);
  assert.equal(writes.at(-1)!.confirmed_18_plus_only, true);
  assert.equal(writes.at(-1)!.updates_channel_id, "new-0");
  assert.match(success.replies.at(-1)!, /Lerche is ready/);
  assert.deepEqual(
    writes.at(-1)!.tts_channel_ids,
    ["text"],
    "room mode retains listening channels",
  );

  const multiple = await run([
    "age:yes",
    "everyone",
    "mode=channel",
    "create-channel=existing",
    "channel=text,voice",
    "confirm-channels",
    "updates:no",
    "model=elevenlabs:eleven_flash_v2_5",
    "default-voice:no",
    "preset-voice=OZ0L6eISlOejga3XjDFt",
    "confirm",
  ]);
  assert.equal(writes.at(-1)!.tts_model, "elevenlabs:eleven_flash_v2_5");
  assert.equal(writes.at(-1)!.default_voice_id, "OZ0L6eISlOejga3XjDFt");
  assert.deepEqual(writes.at(-1)!.tts_channel_ids, ["text", "voice"]);
  assert.match(multiple.replies.at(-1)!, /<#text>, <#voice>/);
  assert.deepEqual(multiple.created, []);

  const retried = await run(
    [
      "age:yes",
      "everyone",
      "mode=channel",
      "create-channel=existing",
      "channel=text",
      "channel=text,voice",
      "confirm-channels",
      "confirm-channels",
      "updates:no",
      "model=elevenlabs:eleven_v3",
      "default-voice:yes",
      "confirm",
    ],
    { blockedChannel: "voice", fixPermissionsOnRetry: true },
  );
  assert.ok(
    retried.replies.some((reply) => reply.includes("cannot use <#voice>")),
  );
  assert.deepEqual(writes.at(-1)!.tts_channel_ids, ["text", "voice"]);
  assert.match(retried.replies.at(-1)!, /Lerche is ready/);

  let previousWrites = writes.length;
  const invalid = await run(
    [
      "age:yes",
      "everyone",
      "mode=channel",
      "create-channel=existing",
      "channel=text,voice",
      "confirm-channels",
      "channel=text",
      "confirm-channels",
      "updates:no",
      "model=elevenlabs:eleven_v3",
      "default-voice:yes",
      "cancel",
    ],
    { blockedChannel: "voice" },
  );
  assert.equal(writes.length, previousWrites);
  assert.ok(
    invalid.replies.some((reply) => reply.includes("cannot use <#voice>")),
  );

  for (const options of [{ blockedChannel: "voice" }, { admin: false }]) {
    previousWrites = writes.length;
    await run(["channel=text,voice"], { configure: true, ...options });
    assert.equal(
      writes.length,
      previousWrites,
      "invalid or unauthorized selection must not save a partial list",
    );
  }
  await run(["channel=text,voice"], { configure: true });
  assert.deepEqual(writes.at(-1)!.tts_channel_ids, ["text", "voice"]);
  assert.equal(writes.at(-1)!.room_prefix_enabled, false);
  assert.equal(writes.at(-1)!.guild_id, "500");
  await run(["channel=voice"], { configure: true });
  assert.deepEqual(
    writes.at(-1)!.tts_channel_ids,
    ["voice"],
    "deselected channels are removed",
  );

  const failed = await run(
    [
      "age:yes",
      "everyone",
      "mode=channel",
      "create-channel=create",
      "updates:yes",
      "model=elevenlabs:eleven_v3",
      "default-voice:yes",
      "confirm",
    ],
    { existingUpdates: true, failSave: true },
  );
  assert.deepEqual(failed.created, ["new-0"]);
  assert.deepEqual(
    failed.deleted,
    ["new-0"],
    "delete the new TTS channel, never the reused updates channel",
  );
  assert.match(failed.replies.at(-1)!, /save failed/);

  const skipped = await run(
    [
      "age:yes",
      "everyone",
      "mode=prefix",
      "updates:no",
      "model=elevenlabs:eleven_v3",
      "default-voice:no",
      "preset-voice=6WwXjDDEMyNmFG95zycZ",
      "confirm",
    ],
    { existingUpdates: true },
  );
  assert.deepEqual(skipped.created, []);
  assert.equal(writes.at(-1)!.default_voice_id, "6WwXjDDEMyNmFG95zycZ");
  assert.equal(writes.at(-1)!.updates_channel_id, "existing");
  assert.match(skipped.replies.at(-1)!, /Lerche is ready/);
  assert.equal(eleven.mock.callCount(), 0);
  assert.equal(fish.mock.callCount(), 0);
});
