import { VOICE_MODULES, type IAM_Voice_Module_Id } from "../iam/objects.ts";
import { createRequire } from "node:module";
const voicePresets = createRequire(import.meta.url)(
  "./voice-presets.json",
) as typeof import("./voice-presets.json");
export const DEFAULTS = {
  ownerId: "122548971737579520",
  ttsChannelName: "lerche-tts",
  idleTimeoutSeconds: 800,
  defaultModel: "elevenlabs:eleven_v3",
  maleElevenLabsVoiceId: "2gPFXx8pN3Avh27Dw5Ma",
  voiceIds: {
    elevenlabs: "cgSgspJ2msm6clMCkdW9",
    fish: "9a9cf47702da476aa4629e2506d4a857",
  },
} as const;

export function getDefaultVoiceId(model: IAM_Voice_Module_Id): string {
  return DEFAULTS.voiceIds[VOICE_MODULES[model].provider];
}

export function isPresetVoice(
  model: IAM_Voice_Module_Id,
  voiceId: string,
): boolean {
  if (voiceId === getDefaultVoiceId(model)) return true;
  if (
    VOICE_MODULES[model].provider === "elevenlabs" &&
    voiceId === DEFAULTS.maleElevenLabsVoiceId
  )
    return true;
  return getPresetVoices(model).some(({ id }) => id === voiceId);
}

export function getPresetVoices(model: IAM_Voice_Module_Id) {
  const provider = VOICE_MODULES[model].provider;
  const { female, male } = voicePresets[provider];
  const voices = [...female, ...male];
  if (provider === "elevenlabs") {
    voices.unshift({
      name: "Lerche",
      id: getDefaultVoiceId(model),
      description: "My usual voice",
    });
  }
  return voices;
}
