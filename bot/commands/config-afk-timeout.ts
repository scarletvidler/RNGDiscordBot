import { SlashCommandBuilder } from "discord.js";
import { BotCommand } from "../types.ts";
import { DBUpsertGuildTTSSettings } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("config-afk-timeout")
    .setDescription(
      "Choose how long Lerche waits before leaving an idle voice channel.",
    )
    .addIntegerOption((option) =>
      option
        .setName("seconds")
        .setDescription("How many seconds to wait (at least 30).")
        .setRequired(true)
        .setMinValue(30),
    ),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply();
    const seconds = interaction.options.getInteger("seconds", true);
    extendedGuild.settings.tts.idle_timeout_seconds = seconds;
    await DBUpsertGuildTTSSettings(extendedGuild.settings.tts);
    await interaction.editReply(
      `I’ll leave voice chat after **${seconds} seconds** of inactivity.`,
    );
  },
};

export default command;
