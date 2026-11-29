import {
  modules,
  voiceSelection,
  emotionTags,
  maxCharacters,
  type GuildPolicy,
} from "./objects.ts";
import { allow, limit } from "./permissions.ts";

export const freeGuild: GuildPolicy = [
  allow(modules, "elevenlabs:eleven_flash_v2_5"),
  allow(voiceSelection),
  limit(maxCharacters, 300),
];

export const starterGuild: GuildPolicy = [
  allow(
    modules,
    "elevenlabs:eleven_flash_v2_5",
    "elevenlabs:eleven_v3",
    "fish:s2.1-pro",
  ),
  allow(voiceSelection),
  allow(emotionTags),
  limit(maxCharacters, 300),
];
