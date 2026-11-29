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
import { VOICE_MODULES, isVoiceModuleId } from "../iam/objects.ts";
import { refreshGuildState } from "../modules/refreshGuildState.ts";
import {
  DBUpsertGuildTTSSettings,
  syncGuildTTSSettingsWithDB,
} from "../../supabase/models/guilds.ts";
import { getDefaultVoiceId } from "../config/defaults.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("config-default-voice")
    .setDescription("Sets the default TTS model and voice for this server.")
    .addStringOption((option) =>
      option
        .setName("model")
        .setDescription("The default TTS model.")
        .setRequired(true)
        .addChoices(
          ...Object.entries(VOICE_MODULES)
            .filter(([, module]) => module.integrated)
            .map(([value, module]) => ({
              name: module.name,
              value,
            })),
        ),
    )
    .addStringOption((option) =>
      option
        .setName("voice-id")
        .setDescription("Voice ID; omit this to use Lerche's provider default.")
        .setRequired(false),
    ),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, _client, guild) {
    await interaction.deferReply();
    await refreshGuildState(guild, interaction.applicationId);
    const selectedModel = interaction.options.getString("model", true);
    if (!isVoiceModuleId(selectedModel)) {
      await interaction.editReply("That TTS model is not supported.");
      return;
    }

    const moduleId = selectedModel;
    if (
      !can(guild, useModule(moduleId)) ||
      !can(VOICE_MODULES[moduleId], isIntegrated)
    ) {
      await interaction.editReply(
        "This server needs Higher Voice Modules to use that model. Standard speech uses ElevenLabs Flash v2.5.",
      );
      return;
    }
    if (
      interaction.options.getString("voice-id")?.trim() &&
      !can(guild, selectVoice)
    ) {
      await interaction.editReply(
        "This server needs voice selection to choose a custom voice.",
      );
      return;
    }

    let voiceId =
      interaction.options.getString("voice-id") ??
      getDefaultVoiceId(selectedModel);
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
