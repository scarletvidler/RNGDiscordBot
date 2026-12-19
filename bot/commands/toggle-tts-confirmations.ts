// Disable TTS replies for this guild

import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { DBUpsertGuildTTSSettings } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("toggle-tts-confirmations")
    .setDescription("Turn playback confirmations in chat on or off."),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply();
    // Update the guild settings to toggle TTS replies
    extendedGuild.settings.tts.replies_enabled =
      !extendedGuild.settings.tts.replies_enabled;
    await DBUpsertGuildTTSSettings(extendedGuild.settings.tts);
    await interaction.editReply(
      extendedGuild.settings.tts.replies_enabled
        ? "I’ll post a confirmation in chat when I queue a message."
        : "I’ll stop posting playback confirmations in chat.",
    );
  },
};

export default command;
