import assert from "node:assert/strict";
import test from "node:test";
import {
  getSpeechOptions,
  stripEmotionTags,
} from "../../../../bot/modules/tts/speechFeatures.ts";
import { DEFAULTS } from "../../../../bot/config/defaults.ts";
import type { DBVoiceUser } from "../../../../supabase/models/voice.ts";

import { allow } from "../../../../bot/iam/permissions.ts";
import { type IAM_Guild_Policy } from "../../../../bot/iam/objects.ts";
import { can, limit, useTextLength } from "../../../../bot/iam/permissions.ts";
import {
  freeGuild,
  liteGuild,
  starterGuild,
  basicGuild,
  plusGuild,
} from "../../../../bot/iam/policies.ts";

test("Free and Lite have a message character cap; missing or invalid limits still deny", () => {
  assert.equal(can({ policy: freeGuild }, useTextLength(300)), true);
  assert.equal(can({ policy: freeGuild }, useTextLength(301)), false);
  assert.equal(can({ policy: liteGuild }, useTextLength(301)), false);
  for (const policy of [starterGuild, basicGuild, plusGuild]) {
    assert.equal(can({ policy }, useTextLength(100_000)), true);
    assert.equal(can({ policy }, useTextLength(-1)), false);
  }
  assert.equal(can({ policy: [] }, useTextLength(1)), false);
  assert.equal(
    can({ policy: [limit("maxCharacters", NaN)] }, useTextLength(1)),
    false,
  );
});
const standard = {
  policy: [
    allow("modules", "elevenlabs:eleven_flash_v2_5"),
  ] as IAM_Guild_Policy,
};
const plus = {
  policy: [
    allow(
      "modules",
      "elevenlabs:eleven_flash_v2_5",
      "elevenlabs:eleven_v3",
      "fish:s2.1-pro",
    ),
    allow("voiceSelection"),
    allow("emotionTags"),
  ],
};

test("standard access removes direction tags while keeping spoken words", () => {
  assert.equal(
    stripEmotionTags("[happy] Hello [whispering] there!"),
    "Hello there!",
  );
  assert.equal(stripEmotionTags("[a custom direction] [laugh]"), "");
  assert.equal(stripEmotionTags("Ordinary words."), "Ordinary words.");
});

test("Free and Lite play the server's male preset even with a saved personal voice", () => {
  const settings = {
    tts_model: DEFAULTS.defaultModel,
    default_voice_id: DEFAULTS.maleElevenLabsVoiceId,
  };
  const personal = { voice_id: "custom", voice_provider: DEFAULTS.defaultModel } as DBVoiceUser;
  for (const policy of [freeGuild, liteGuild]) {
    assert.equal(getSpeechOptions(settings, personal, { policy }).voiceId, settings.default_voice_id);
  }
  assert.equal(
    getSpeechOptions({ ...settings, tts_model: "fish:s2.1-pro" }, null, { policy: liteGuild }).voiceId,
    DEFAULTS.voiceIds.fish,
  );
});

test("expired access ignores stored custom voices and high models without changing settings", () => {
  const settings = {
    tts_model: "fish:s2.1-pro",
    default_voice_id: "guild-fish-voice",
  };
  const voice = {
    voice_provider: "fish:s2.1-pro",
    voice_id: "personal-fish-voice",
  } as DBVoiceUser;
  assert.deepEqual(getSpeechOptions(settings, voice, standard), {
    model: "elevenlabs:eleven_flash_v2_5",
    voiceId: DEFAULTS.voiceIds.elevenlabs,
  });
  assert.equal(settings.default_voice_id, "guild-fish-voice");
  assert.equal(voice.voice_id, "personal-fish-voice");
  assert.deepEqual(getSpeechOptions(settings, voice, plus), {
    model: "fish:s2.1-pro",
    voiceId: "personal-fish-voice",
  });
});

test("voice and model access are checked independently", () => {
  const settings = {
    tts_model: "elevenlabs:eleven_v3",
    default_voice_id: "guild-voice",
  };
  const voice = {
    voice_provider: "elevenlabs:eleven_v3",
    voice_id: "personal-voice",
  } as DBVoiceUser;
  assert.deepEqual(getSpeechOptions(settings, null, { policy: basicGuild }), {
    model: "elevenlabs:eleven_v3",
    voiceId: "guild-voice",
  });
  assert.deepEqual(getSpeechOptions(settings, voice, { policy: basicGuild }), {
    model: "elevenlabs:eleven_v3",
    voiceId: "personal-voice",
  });
  assert.deepEqual(
    getSpeechOptions(settings, voice, {
      policy: [...standard.policy, allow("voiceSelection")],
    }),
    {
      model: "elevenlabs:eleven_flash_v2_5",
      voiceId: "personal-voice",
    },
  );
  assert.deepEqual(
    getSpeechOptions(settings, voice, {
      policy: plus.policy.filter(
        (grant) => grant.permission !== "voiceSelection",
      ),
    }),
    {
      model: "elevenlabs:eleven_v3",
      voiceId: DEFAULTS.voiceIds.elevenlabs,
    },
  );
});

test("provider fallback never sends a Fish voice ID to ElevenLabs", () => {
  assert.throws(
    () =>
      getSpeechOptions(
        { tts_model: "Fish: s2.1-pro", default_voice_id: "fish-voice" },
        null,
        plus,
      ),
    /Unknown IAM voice module/,
  );
  const settings = {
    tts_model: "fish:s2.1-pro",
    default_voice_id: "fish-voice",
  };
  assert.deepEqual(
    getSpeechOptions(settings, null, {
      policy: [...standard.policy, allow("voiceSelection")],
    }),
    {
      model: "elevenlabs:eleven_flash_v2_5",
      voiceId: DEFAULTS.voiceIds.elevenlabs,
    },
  );
});

test("module grants allow one advanced model without granting every advanced model", () => {
  const access = {
    policy: [
      allow("modules", "elevenlabs:eleven_flash_v2_5", "elevenlabs:eleven_v3"),
    ],
  };
  assert.equal(
    getSpeechOptions(
      { tts_model: "elevenlabs:eleven_v3", default_voice_id: "" },
      null,
      access,
    ).model,
    "elevenlabs:eleven_v3",
  );
  assert.equal(
    getSpeechOptions(
      { tts_model: "fish:s2.1-pro", default_voice_id: "" },
      null,
      access,
    ).model,
    "elevenlabs:eleven_flash_v2_5",
  );
});
