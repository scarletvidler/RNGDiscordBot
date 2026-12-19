import type { BotCommand } from "../types.ts";
import { ChatInputCommandInteraction, SlashCommandBuilder } from "discord.js";
import { botVersion } from "../version.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("version")
    .setDescription("See which version of Lerche is running."),

  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.reply({
      content: `I’m running **Lerche v${botVersion}**.`,
    });
  },
};

export default command;
