import assert from "node:assert/strict";
import test from "node:test";
import { ChannelType, Collection } from "discord.js";
import { installer } from "../../../bot/modules/installer.ts";
import defaultVoice from "../../../bot/commands/config-default-voice.ts";
import personalVoice from "../../../bot/commands/personal-set-my-voice.ts";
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
  assert.deepEqual(
    choices.map((choice) => choice.value),
    ["elevenlabs:eleven_flash_v2_5"],
  );
  guild.policy = liteGuild;
  await suggest();
  assert.deepEqual(choices.map((choice) => choice.value).sort(), [
    "elevenlabs:eleven_flash_v2_5",
    "fish:s2.1-pro",
  ]);
  assert.equal(can(guild, useEmotionTags), false);
  assert.equal(can(guild, selectVoice), false);
  for (const policy of [starterGuild, basicGuild]) {
    guild.policy = policy;
    await suggest();
    assert.deepEqual(choices.map((choice) => choice.value).sort(), [
      "elevenlabs:eleven_flash_v2_5",
      "elevenlabs:eleven_v3",
      "fish:s2.1-pro",
    ]);
    assert.equal(can(guild, selectVoice), policy === basicGuild);
  }
  assert.equal(can({ policy: starterGuild }, useEmotionTags), false);
  assert.equal(can({ policy: basicGuild }, useEmotionTags), true);
  guild.policy = basicGuild;
  interaction.commandName = "personal-set-my-voice";
  await suggest();
  assert.deepEqual(choices.map((choice) => choice.value).sort(), [
    "elevenlabs:eleven_flash_v2_5",
    "elevenlabs:eleven_v3",
    "fish:s2.1-pro",
  ]);
  guild.policy = freeGuild;
  interaction.commandName = "personal-set-my-voice";
  await suggest();
  assert.equal(choices.length, 0);
  guild.policy = [
    ...plusGuild,
    { permission: "modules", moduleIds: ["fish:s3-pro"] },
  ];
  await suggest();
  assert.deepEqual(choices.map((choice) => choice.value).sort(), [
    "elevenlabs:eleven_flash_v2_5",
    "elevenlabs:eleven_v3",
    "elevenlabs:eleven_v4",
    "fish:drama-3",
    "fish:s2.1-pro",
  ]);
  guild.policy = [];
  await suggest();
  assert.equal(choices.length, 0);
});

test("voice commands deny unavailable benefits before provider calls or setting writes", async (t) => {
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
                policy_name: "freeGuild",
                expires_at: null,
              },
        error: null,
      }),
    };
  });

  t.mock.method(db, "from", () => {
    throw new Error("Unexpected setting write");
  });
  t.mock.method(ElevenLabs, "getInstance", () => {
    throw new Error("Unexpected provider call");
  });
  t.mock.method(FishAudio, "getInstance", () => {
    throw new Error("Unexpected provider call");
  });
  let selectedModel = "elevenlabs:eleven_v3";
  const replies: string[] = [];
  const interaction = {
    applicationId: "100",
    guildId: "500",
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
      { id: "500", policy: freeGuild, settings: { logging: {} } } as Parameters<
        typeof command.execute
      >[2],
    );
  };
  await execute(defaultVoice);
  assert.match(replies.at(-1)!, /not included in this server's package/);
  selectedModel = "elevenlabs:eleven_flash_v2_5";
  await execute(defaultVoice);
  assert.match(replies.at(-1)!, /voice selection/);
  await execute(personalVoice);
  assert.match(replies.at(-1)!, /voice selection/);
});

test("installer requires explicit age consent and rolls back only channels it creates", async (t) => {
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
    options: { existingUpdates?: boolean; failSave?: boolean } = {},
  ) => {
    failSave = options.failSave ?? false;
    const deleted: string[] = [];
    const created: string[] = [];
    const channel = (id: string, name: string) => ({
      id,
      name,
      type: ChannelType.GuildText,
      delete: async () => {
        deleted.push(id);
      },
    });
    const channels = new Collection<string, ReturnType<typeof channel>>();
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
    const guild = {
      id: "500",
      roles: { cache: new Map() },
      members: {
        me: { id: "bot", permissions, permissionsIn: () => permissions },
      },
      channels: {
        fetch: async () => {
          channelReads++;
          return channels;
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
      reply: async () => {},
      editReply: async ({ content }: { content: string }) => {
        replies.push(content);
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
            customId: `tts-install:install:${suffix}`,
            user: interaction.user,
            values: [value],
            isButton: () => !value,
            isStringSelectMenu: () => Boolean(value),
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
          updates_channel_id: options.existingUpdates ? "existing" : null,
        },
      },
    };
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
    "confirm",
  ]);
  assert.deepEqual(success.created, ["new-0"]);
  assert.deepEqual(success.deleted, []);
  assert.equal(writes.at(-1)!.confirmed_18_plus_only, true);
  assert.equal(writes.at(-1)!.updates_channel_id, "new-0");
  assert.match(success.replies.at(-1)!, /Lerche is ready/);

  const failed = await run(
    [
      "age:yes",
      "everyone",
      "mode=channel",
      "create-channel=create",
      "updates:yes",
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
    ["age:yes", "everyone", "mode=prefix", "updates:no", "confirm"],
    { existingUpdates: true },
  );
  assert.deepEqual(skipped.created, []);
  assert.equal(writes.at(-1)!.updates_channel_id, "existing");
  assert.match(skipped.replies.at(-1)!, /Lerche is ready/);
  assert.equal(eleven.mock.callCount(), 0);
  assert.equal(fish.mock.callCount(), 0);
});
