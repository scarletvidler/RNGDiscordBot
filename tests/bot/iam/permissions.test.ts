import assert from "node:assert/strict";
import test from "node:test";
import {
  allow,
  limit,
  can,
  useModule,
  isIntegrated,
  useEmotionTags,
  selectVoice,
  useTextLength,
} from "../../../bot/iam/permissions.ts";
import {
  modules,
  voiceSelection,
  emotionTags,
  maxCharacters,
  VOICE_MODULES,
  type Guild,
  type GuildPolicy,
  type VoiceModule,
} from "../../../bot/iam/objects.ts";
import {
  freeGuild,
  starterGuild,
  EXAMPLE_GUILD,
} from "../../../bot/iam/policies.ts";

const flash = VOICE_MODULES["elevenlabs:eleven_flash_v2_5"];
const v3 = VOICE_MODULES["elevenlabs:eleven_v3"];

function guildWith(policy: GuildPolicy): Guild {
  return { ...EXAMPLE_GUILD, policy };
}

function moduleWith(
  emotionTags: VoiceModule["attributes"]["emotionTags"],
): VoiceModule {
  return { ...v3, attributes: { emotionTags } };
}

test("free policy grants Flash and voice selection but not emotions", () => {
  const guild = guildWith(freeGuild);
  assert.equal(can(guild, useModule("elevenlabs:eleven_flash_v2_5")), true);
  assert.equal(can(guild, useModule("elevenlabs:eleven_v3")), false);
  assert.equal(can(guild, useModule("fish:s2.1-pro")), false);
  assert.equal(can(guild, selectVoice), true);
  assert.equal(can(guild, useEmotionTags), false);
});

test("starter policy grants its extra modules and emotions", () => {
  const guild = guildWith(starterGuild);
  for (const moduleId of [
    "elevenlabs:eleven_flash_v2_5",
    "elevenlabs:eleven_v3",
    "fish:s2.1-pro",
  ] as const) {
    assert.equal(can(guild, useModule(moduleId)), true);
  }
  assert.equal(can(guild, useModule("elevenlabs:eleven_v4")), false);
  assert.equal(can(guild, selectVoice), true);
  assert.equal(can(guild, useEmotionTags), true);
});

test("missing grants deny instead of granting unrelated permissions", () => {
  const empty = guildWith([]);
  assert.equal(can(empty, useModule("elevenlabs:eleven_flash_v2_5")), false);
  assert.equal(can(empty, useEmotionTags), false);
  assert.equal(can(empty, selectVoice), false);
  assert.equal(can(empty, useTextLength(1)), false);
  assert.equal(can(guildWith([allow(emotionTags)]), selectVoice), false);
  assert.equal(can(guildWith([allow(voiceSelection)]), useEmotionTags), false);
  assert.equal(
    can(guildWith([allow(modules)]), useModule("elevenlabs:eleven_v3")),
    false,
  );
});

test("module grants remain separate from integration and module capability", () => {
  const guild = guildWith([
    allow(modules, "elevenlabs:eleven_v4"),
    allow(emotionTags),
  ]);
  assert.equal(can(guild, useModule("elevenlabs:eleven_v4")), true);
  assert.equal(can(VOICE_MODULES["elevenlabs:eleven_v4"], isIntegrated), false);
  assert.equal(can(flash, isIntegrated), true);
  assert.equal(can(guild, useEmotionTags), true);
  assert.equal(can(flash, useEmotionTags), false);
});

test("same emotion check reads policy grants or known module capabilities", () => {
  assert.equal(can(guildWith(starterGuild), useEmotionTags), true);
  assert.equal(can(guildWith(freeGuild), useEmotionTags), false);
  assert.equal(can(v3, useEmotionTags), true);
  assert.equal(can(moduleWith("parentheses"), useEmotionTags), true);
  assert.equal(can(moduleWith(null), useEmotionTags), false);
  assert.equal(can(moduleWith("none"), useEmotionTags), false);
});

test("checks use the assigned policy without leaking another guild's grants", () => {
  const free = guildWith(freeGuild);
  const starter = { ...guildWith(starterGuild), id: "another-guild" };
  assert.equal(can(starter, useEmotionTags), true);
  assert.equal(can(free, useEmotionTags), false);
  starter.policy = freeGuild;
  assert.equal(can(starter, useEmotionTags), false);
  assert.equal(can(guildWith(starterGuild), useEmotionTags), true);
});

test("module grant declarations can combine without granting other features", () => {
  const guild = guildWith([
    allow(modules, "elevenlabs:eleven_v3"),
    allow(modules, "fish:s2.1-pro"),
  ]);
  assert.equal(can(guild, useModule("elevenlabs:eleven_v3")), true);
  assert.equal(can(guild, useModule("fish:s2.1-pro")), true);
  assert.equal(can(guild, selectVoice), false);
});

test("policy character limits include the exact boundary", () => {
  for (const policy of [freeGuild, starterGuild]) {
    assert.equal(can(guildWith(policy), useTextLength(300)), true);
    assert.equal(can(guildWith(policy), useTextLength(301)), false);
  }
  assert.equal(
    can(guildWith([limit(maxCharacters, 600)]), useTextLength(600)),
    true,
  );
  assert.equal(
    can(guildWith([limit(maxCharacters, 600)]), useTextLength(601)),
    false,
  );
  // Empty-speech validation is separate from checking length.
  assert.equal(can(EXAMPLE_GUILD, useTextLength(0)), true);
});

test("invalid lengths and invalid or ambiguous limits deny", () => {
  for (const value of [
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.equal(can(EXAMPLE_GUILD, useTextLength(value)), false);
    assert.equal(
      can(guildWith([limit(maxCharacters, value)]), useTextLength(0)),
      false,
    );
  }
  assert.equal(
    can(guildWith([limit(maxCharacters, 0)]), useTextLength(0)),
    false,
  );
  assert.equal(
    can(
      guildWith([limit(maxCharacters, 300), limit(maxCharacters, 600)]),
      useTextLength(1),
    ),
    false,
  );
});

// Typechecked without executing intentionally invalid calls.
function checkTypes(): void {
  // @ts-expect-error Voice selection is a guild permission.
  can(v3, selectVoice);
  // @ts-expect-error Character allowances belong only to guild policies.
  can(v3, useTextLength(300));
  // @ts-expect-error Integration is a module property.
  can(EXAMPLE_GUILD, isIntegrated);
  // @ts-expect-error Unknown module IDs cannot be granted.
  allow(modules, "unknown");
  // @ts-expect-error Numeric allowances use limit(), not allow().
  allow(maxCharacters);
}
