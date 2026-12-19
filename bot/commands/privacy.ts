import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("privacy")
    .setDescription("Read Lerche’s privacy policy."),
  async execute(interaction) {
    await interaction.reply({
      content: "[Read the privacy policy](https://www.lerche.app/privacy)",
      flags: MessageFlags.Ephemeral | MessageFlags.SuppressEmbeds,
      allowedMentions: { parse: [] },
    });
  },
};

export default command;
