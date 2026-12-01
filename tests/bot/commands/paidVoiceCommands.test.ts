import assert from "node:assert/strict";
import test from "node:test";
import defaultVoice from "../../../bot/commands/config-default-voice.ts";
import personalVoice from "../../../bot/commands/personal-set-my-voice.ts";
import ElevenLabs from "../../../bot/modules/ElevenLabs.ts";
import FishAudio from "../../../bot/modules/FishAudio.ts";
import { getSupabaseAdmin } from "../../../supabase/client.ts";
import { freeGuild, plusGuild } from "../../../bot/iam/policies.ts";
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
  assert.match(replies.at(-1)!, /Higher Voice Modules/);
  selectedModel = "elevenlabs:eleven_flash_v2_5";
  await execute(defaultVoice);
  assert.match(replies.at(-1)!, /voice selection/);
  await execute(personalVoice);
  assert.match(replies.at(-1)!, /voice selection/);
});
