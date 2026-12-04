export interface IAM_Voice_Modules {
  name: string;
  provider: "elevenlabs" | "fish";
  modelId: string;
  integrated: boolean;
  status: "current" | "development" | "deprecated" | "unverified";
  attributes: {
    // null means unknown; none means unsupported.
    emotionTags: "brackets" | "parentheses" | "none" | null;
  };
}
export const VOICE_MODULES = {
  "elevenlabs:eleven_v4": {
    name: "ElevenLabs v4",
    provider: "elevenlabs",
    modelId: "eleven_v4",
    integrated: true,
    status: "current",
    attributes: {
      emotionTags: "brackets",
    },
  },
  "elevenlabs:eleven_v4_turbo": {
    name: "ElevenLabs v4 Turbo",
    provider: "elevenlabs",
    modelId: "eleven_v4_turbo",
    integrated: false,
    status: "current",
    attributes: {
      emotionTags: "brackets",
    },
  },
  "elevenlabs:eleven_v3": {
    name: "ElevenLabs v3",
    provider: "elevenlabs",
    modelId: "eleven_v3",
    integrated: true,
    status: "current",
    attributes: {
      emotionTags: "brackets",
    },
  },
  "elevenlabs:eleven_v3_conversational": {
    name: "ElevenLabs v3 Conversational",
    provider: "elevenlabs",
    modelId: "eleven_v3_conversational",
    integrated: false,
    status: "current",
    attributes: {
      emotionTags: "brackets",
    },
  },
  "elevenlabs:eleven_flash_v2_5": {
    name: "ElevenLabs Flash v2.5",
    provider: "elevenlabs",
    modelId: "eleven_flash_v2_5",
    integrated: true,
    status: "current",
    attributes: {
      emotionTags: "none",
    },
  },
  "fish:drama-3": {
    name: "Fish Audio Drama 3",
    provider: "fish",
    modelId: "drama-3",
    integrated: true,
    status: "current",
    attributes: {
      emotionTags: "brackets",
    },
  },
  "fish:s3-pro": {
    name: "Fish Audio S3 Pro",
    provider: "fish",
    modelId: "s3-pro",
    integrated: false,
    status: "unverified",
    attributes: {
      emotionTags: null,
    },
  },
  "fish:s2.1-pro": {
    name: "Fish Audio S2.1 Pro",
    provider: "fish",
    modelId: "s2.1-pro",
    integrated: true,
    status: "current",
    attributes: {
      emotionTags: "brackets",
    },
  },
  "fish:s2.1-pro-free": {
    name: "Fish Audio S2.1 Pro Free",
    provider: "fish",
    modelId: "s2.1-pro-free",
    integrated: false,
    status: "development",
    attributes: {
      emotionTags: "brackets",
    },
  },
} satisfies Record<string, IAM_Voice_Modules>;

export type IAM_Voice_Module_Id = keyof typeof VOICE_MODULES;

export function isVoiceModuleId(value: string): value is IAM_Voice_Module_Id {
  return Object.hasOwn(VOICE_MODULES, value);
}

export function resolveVoiceModuleId(value: string) {
  const input = value.trim().toLowerCase();
  return (Object.keys(VOICE_MODULES) as IAM_Voice_Module_Id[]).find(
    (id) => id === input || VOICE_MODULES[id].name.toLowerCase() === input,
  );
}

export const modules = "modules";
export const voiceSelection = "voiceSelection";
export const emotionTags = "emotionTags";
export const maxCharacters = "maxCharacters";
export const voteIntervalHours = "voteIntervalHours";

export type IAM_Permission = "modules" | "voiceSelection" | "emotionTags";

export type IAM_Guild_Policy = readonly (
  | { permission: IAM_Permission; moduleIds: readonly IAM_Voice_Module_Id[] }
  | { permission: "maxCharacters"; value: number | null }
  | { permission: "voteIntervalHours"; value: number | null }
)[];

export interface IAM_Guild {
  policy: IAM_Guild_Policy;
}
