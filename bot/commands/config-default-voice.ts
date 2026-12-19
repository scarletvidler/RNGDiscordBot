import { SlashCommandBuilder } from "discord.js";
import { BotCommand } from "../types.ts";
import ElevenLabs from "../modules/ElevenLabs.ts";
import FishAudio from "../modules/FishAudio.ts";
import {
  can,
  useModule,
  selectVoice,
  isIntegrated,
} from "../iam/permissions.ts";
import { VOICE_MODULES, resolveVoiceModuleId } from "../iam/objects.ts";
import { refreshGuildState } from "../modules/refreshGuildState.ts";
import {
  DBUpsertGuildTTSSettings,
  syncGuildTTSSettingsWithDB,
} from "../../supabase/models/guilds.ts";
import { getDefaultVoiceId, isPresetVoice } from "../config/defaults.ts";
import { autocompleteVoiceModels } from "../modules/autocompleteVoiceModels.ts";

const command: BotCommand = {
  autocomplete: autocompleteVoiceModels,
  data: new SlashCommandBuilder()
    .setName("config-default-voice")
    .setDescription("Choose the server’s default voice model and voice.")
    .addStringOption((option) =>
      option
        .setName("model")
        .setDescription("Choose a voice model for this server.")
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addStringOption((option) =>
      option
        .setName("voice-id")
        .setDescription(
          "Pick a preset or enter a voice ID. Leave blank for the default.",
        )
        .setRequired(false)
        .setAutocomplete(true),
    ),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, _client, guild) {
    await interaction.deferReply();
    await refreshGuildState(guild);
    const selectedModel = resolveVoiceModuleId(
      interaction.options.getString("model", true),
    );
    if (!selectedModel) {
      await interaction.editReply(
        "I don’t recognize that model. Pick one from the suggestions.",
      );
      return;
    }

    const moduleId = selectedModel;
    if (
      !can(guild, useModule(moduleId)) ||
      !can(VOICE_MODULES[moduleId], isIntegrated)
    ) {
      await interaction.editReply(
        "This model is not included in this server's package. Choose a model from the available suggestions.",
      );
      return;
    }
    let voiceId =
      interaction.options.getString("voice-id")?.trim() ||
      getDefaultVoiceId(selectedModel);
    if (!isPresetVoice(selectedModel, voiceId) && !can(guild, selectVoice)) {
      await interaction.editReply(
        "This plan supports presets. Choose a suggested voice or leave `voice-id` blank for the default.",
      );
      return;
    }

    try {
      voiceId =
        VOICE_MODULES[selectedModel].provider === "fish"
          ? await FishAudio.getInstance().ensureVoiceAvailable(voiceId)
          : await ElevenLabs.getInstance().ensureVoiceAvailable(voiceId);
    } catch (error) {
      console.error("Error validating default voice:", error);
      await interaction.editReply(
        `I couldn’t use that voice with **${VOICE_MODULES[selectedModel].name}**. Check the ID or choose a preset.`,
      );
      return;
    }

    const settings = await DBUpsertGuildTTSSettings({
      guild_id: guild.id,
      default_voice_id: voiceId,
      tts_model: selectedModel,
    });
    syncGuildTTSSettingsWithDB(settings, guild);
    await interaction.editReply(
      `I’ll use **${VOICE_MODULES[selectedModel].name}** with voice \`${voiceId}\` by default on this server.`,
    );
  },
};

export default command;
