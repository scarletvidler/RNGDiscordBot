import { SlashCommandBuilder } from "discord.js";
import { BotCommand } from "../types.ts";

const helpCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("help")
    .setDescription("Explains how to use the bot and its commands."),
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply();
    const helpMessage = `
**Hi! I'm Lerche, a Discord bot that can read messages aloud in voice channels.**
- Use \`/vote\` to earn 100 bonus tokens for this server. Voting is optional.
- You can join my how-to-use server here: https://discord.gg/XMznfREnuH
- Use \`/privacy\` for data handling, the privacy policy, and deletion requests.
- Thank you for using me! If you have any questions or need assistance, feel free ask for help on that server.
`;
    await interaction.editReply(helpMessage);
  },
};
export default helpCommand;
