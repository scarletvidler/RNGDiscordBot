import { VOICE_MODULES, type IAM_Voice_Module_Id } from "../iam/objects.ts";
export const DEFAULTS = {
  ownerId: "122548971737579520",
  ttsChannelName: "lerche-tts",
  idleTimeoutSeconds: 600,
  defaultModel: "elevenlabs:eleven_flash_v2_5",
  voiceIds: {
    elevenlabs: "cgSgspJ2msm6clMCkdW9",
    fish: "9a9cf47702da476aa4629e2506d4a857",
  },
} as const;

export function getDefaultVoiceId(model: IAM_Voice_Module_Id): string {
  return DEFAULTS.voiceIds[VOICE_MODULES[model].provider];
}
