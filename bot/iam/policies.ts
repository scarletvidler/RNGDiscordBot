import {
  modules,
  voiceSelection,
  emotionTags,
  maxCharacters,
  type IAM_Guild_Policy,
} from "./objects.ts";
import { allow, limit } from "./permissions.ts";

export const freeGuild: IAM_Guild_Policy = [
  allow(modules, "elevenlabs:eleven_flash_v2_5"),
  limit(maxCharacters, 300),
];

export const starterGuild: IAM_Guild_Policy = [...freeGuild];
export const basicGuild: IAM_Guild_Policy = [...freeGuild];

export const plusGuild: IAM_Guild_Policy = [
  allow(
    modules,
    "elevenlabs:eleven_flash_v2_5",
    "elevenlabs:eleven_v3",
    "elevenlabs:eleven_v4",
    "fish:s2.1-pro",
    "fish:drama-3",
  ),
  allow(voiceSelection),
  allow(emotionTags),
  limit(maxCharacters, 300),
];

export const policies = { freeGuild, starterGuild, basicGuild, plusGuild };
