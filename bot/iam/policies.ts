import {
  modules,
  voiceSelection,
  emotionTags,
  maxCharacters,
  type IAM_Guild_Policy,
} from "./objects.ts";
import { allow, limit } from "./permissions.ts";

export const freeGuild: IAM_Guild_Policy = [
  allow(modules, "elevenlabs:eleven_v3", "elevenlabs:eleven_flash_v2_5"),
  limit(maxCharacters, 300),
];

export const liteGuild: IAM_Guild_Policy = [
  allow(
    modules,
    "elevenlabs:eleven_v3",
    "elevenlabs:eleven_flash_v2_5",
    "fish:s2.1-pro",
  ),
  limit(maxCharacters, 300),
];

export const starterGuild: IAM_Guild_Policy = [
  allow(
    modules,
    "elevenlabs:eleven_flash_v2_5",
    "fish:s2.1-pro",
    "elevenlabs:eleven_v3",
  ),
  limit(maxCharacters, null),
];

const allVoiceModels = allow(
  modules,
  "elevenlabs:eleven_v3",
  "elevenlabs:eleven_flash_v2_5",
  "elevenlabs:eleven_v4",
  "fish:s2.1-pro",
  "fish:drama-3",
);

export const basicGuild: IAM_Guild_Policy = [
  allVoiceModels,
  allow(emotionTags),
  allow(voiceSelection),
  limit(maxCharacters, null),
];

export const plusGuild: IAM_Guild_Policy = [
  allVoiceModels,
  allow(voiceSelection),
  allow(emotionTags),
  limit(maxCharacters, null),
];

export const policies = {
  freeGuild,
  liteGuild,
  starterGuild,
  basicGuild,
  plusGuild,
};
