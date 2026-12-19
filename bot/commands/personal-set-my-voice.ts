import { BotCommand } from "../types.ts";
import { SlashCommandBuilder } from "discord.js";
import ElevenLabs from "../modules/ElevenLabs.ts";
import { createVoice, type DBVoiceUser } from "../../supabase/models/voice.ts";
import FishAudio from "../modules/FishAudio.ts";
import {
  can,
  useModule,
  selectVoice,
  isIntegrated,
} from "../iam/permissions.ts";
import { VOICE_MODULES, resolveVoiceModuleId } from "../iam/objects.ts";
import { refreshGuildState } from "../modules/refreshGuildState.ts";
import { getDefaultVoiceId } from "../config/defaults.ts";
import { autocompleteVoiceModels } from "../modules/autocompleteVoiceModels.ts";

const command: BotCommand = {
  autocomplete: autocompleteVoiceModels,
  data: new SlashCommandBuilder()
    .setName("personal-set-my-voice")
    .setDescription("Choose your own voice for this server.")
    .addStringOption((option) =>
      option
        .setName("model-type")
        .setDescription("Choose a model for your voice.")
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addStringOption((option) =>
      option
        .setName("voice-id")
        .setDescription("Enter the ID of the voice you want to use.")
        .setRequired(false),
    ),
  async execute(interaction, client, guild) {
    await interaction.deferReply();
    await refreshGuildState(guild);
    const selectedModel = resolveVoiceModuleId(
      interaction.options.getString("model-type", true),
    );
    if (!selectedModel) {
      await interaction.editReply("That TTS model is not supported.");
      return;
    }
    if (!can(guild, selectVoice)) {
      await interaction.editReply(
        "This server’s plan doesn’t include personal voices.",
      );
      return;
    }
    const moduleId = selectedModel;
    if (
      !can(guild, useModule(moduleId)) ||
      !can(VOICE_MODULES[moduleId], isIntegrated)
    ) {
      await interaction.editReply(
        "That model isn’t available here. Pick one from the suggestions.",
      );
      return;
    }
    const modelType = selectedModel;
    let voiceId = interaction.options.getString("voice-id")?.trim() || null;
    let voiceName: string = "";

    try {
      if (VOICE_MODULES[modelType].provider === "elevenlabs") {
        const ElevenLabsInstance = ElevenLabs.getInstance();
        voiceId = voiceId ?? getDefaultVoiceId(modelType);
        voiceId = await ElevenLabsInstance.ensureVoiceAvailable(voiceId);
        voiceName = await ElevenLabsInstance.getVoiceName(voiceId);
      } else {
        voiceId = voiceId ?? getDefaultVoiceId(modelType);
        voiceId = await FishAudio.getInstance().ensureVoiceAvailable(voiceId);
        voiceName = "Fish Voice";
      }
    } catch (error) {
      console.error("Error ensuring voice availability:", error);
      await interaction.editReply(
        "I couldn’t access that voice. Check the voice ID and try again.",
      );
      return;
    }

    console.log(`Voice id: ${voiceId}`);

    let savedVoice: DBVoiceUser;
    try {
      savedVoice = (await createVoice({
        owner_id: interaction.user.id,
        voice_id: voiceId,
        voice_name: voiceName,
        voice_provider: modelType,
        guild_id: interaction.guildId!,
        owner_type: "user",
        created_at: new Date().toISOString(),
      })) as DBVoiceUser;
    } catch (error) {
      console.error("Error saving personal voice:", error);
      await interaction.editReply(
        "I couldn’t save your voice. Please try again later.",
      );
      return;
    }

    const cachedUser = guild.users.find(
      (user) => user.id === interaction.user.id,
    );
    if (cachedUser) {
      cachedUser.voice = savedVoice;
      cachedUser.voiceLoaded = true;
    } else {
      guild.users.push({
        id: interaction.user.id,
        voice: savedVoice,
        voiceLoaded: true,
      });
    }

    await interaction.editReply(
      "I’ve saved your personal voice for this server.",
    );
  },
};

export default command;
