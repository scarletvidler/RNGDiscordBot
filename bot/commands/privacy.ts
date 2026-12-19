import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { PRIVACY_POLICY_URL } from "../modules/privacy.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("privacy")
    .setDescription("Read Lerche’s privacy policy."),
  async execute(interaction) {
    await interaction.reply({
      content: `[Read the privacy policy](${PRIVACY_POLICY_URL})`,
      flags: MessageFlags.Ephemeral | MessageFlags.SuppressEmbeds,
      allowedMentions: { parse: [] },
    });
  },
};

export default command;
