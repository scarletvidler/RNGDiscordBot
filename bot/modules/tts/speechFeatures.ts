import type { DBGuildTtsSettings } from "../../../supabase/models/guilds.ts";
import type {
  DBVoiceRole,
  DBVoiceUser,
} from "../../../supabase/models/voice.ts";
import { DEFAULTS, getDefaultVoiceId, isPresetVoice } from "../../config/defaults.ts";
import {
  can,
  selectVoice,
  useModule,
  isIntegrated,
} from "../../iam/permissions.ts";
import {
  VOICE_MODULES,
  isVoiceModuleId,
  type IAM_Guild,
  type IAM_Voice_Module_Id,
} from "../../iam/objects.ts";

export function stripEmotionTags(text: string): string {
  return text
    .replace(/\[[^\]\r\n]*\]/g, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

export function getSpeechOptions(
  settings: Pick<DBGuildTtsSettings, "tts_model" | "default_voice_id">,
  voice: DBVoiceUser | DBVoiceRole | null,
  guild: IAM_Guild,
): { model: IAM_Voice_Module_Id; voiceId: string } {
  const configuredModel =
    (can(guild, selectVoice) && voice?.voice_provider) || settings.tts_model;
  const selectedModel = configuredModel || DEFAULTS.defaultModel;
  if (!isVoiceModuleId(selectedModel))
    throw new Error("Unknown IAM voice module");
  let model = selectedModel;
  const configuredProvider = VOICE_MODULES[model].provider;

  if (
    !can(guild, useModule(model)) ||
    !can(VOICE_MODULES[model], isIntegrated)
  ) {
    model = DEFAULTS.defaultModel;
  }

  if (!can(guild, useModule(model)) || !can(VOICE_MODULES[model], isIntegrated))
    throw new Error("This server cannot use the default voice module");

  let voiceId = getDefaultVoiceId(model);
  if (
    can(guild, selectVoice) &&
    configuredProvider === VOICE_MODULES[model].provider
  ) {
    voiceId = voice?.voice_id || settings.default_voice_id || voiceId;
  } else if (configuredProvider === VOICE_MODULES[model].provider && settings.default_voice_id && isPresetVoice(model, settings.default_voice_id)) {
    voiceId = settings.default_voice_id;
  }
  return { model, voiceId };
}
