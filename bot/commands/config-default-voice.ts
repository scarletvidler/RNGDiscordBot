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
import { DEFAULTS, getDefaultVoiceId, isPresetVoice } from "../config/defaults.ts";
import { autocompleteVoiceModels } from "../modules/autocompleteVoiceModels.ts";

const command: BotCommand = {
  autocomplete: autocompleteVoiceModels,
  data: new SlashCommandBuilder()
    .setName("config-default-voice")
    .setDescription("Sets the default TTS model and voice for this server.")
    .addStringOption((option) =>
      option
        .setName("model")
        .setDescription("The default TTS model.")
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addStringOption((option) =>
      option
        .setName("voice-id")
        .setDescription("Voice ID; omit this to use Lerche's provider default.")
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
      await interaction.editReply("That TTS model is not supported.");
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
    let voiceId = interaction.options.getString("voice-id")?.trim() || getDefaultVoiceId(selectedModel);
    if (
      !isPresetVoice(selectedModel, voiceId) &&
      !can(guild, selectVoice)
    ) {
      await interaction.editReply(
        VOICE_MODULES[selectedModel].provider === "elevenlabs"
          ? `Use the default female voice or enter \`${DEFAULTS.maleElevenLabsVoiceId}\` for the male voice. Other IDs require custom voice selection.`
          : "This server needs voice selection to choose a custom voice.",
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
        `Voice ID ${voiceId} is not accessible for ${VOICE_MODULES[selectedModel].name}.`,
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
      `Default voice set to \`${voiceId}\` using **${VOICE_MODULES[selectedModel].name}**.`,
    );
  },
};

export default command;
