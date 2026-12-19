// Disable TTS replies for this guild

import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { DBUpsertGuildTTSSettings } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("toggle-tts-confirmations")
    .setDescription(
      "Turn playback confirmations and vote reminders on or off.",
    ),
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
        ? "I’ll confirm queued messages in chat and occasionally remind you about voting."
        : "I’ll stop posting playback confirmations and vote reminders.",
    );
  },
};

export default command;
