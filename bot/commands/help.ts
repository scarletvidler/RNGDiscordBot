import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { BotCommand } from "../types.ts";
import { VOTE_REWARD } from "../../supabase/models/guildTokens.ts";

const helpCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("help")
    .setDescription("Learn how to have Lerche read messages aloud."),
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const helpMessage = `
**Hi! I'm Lerche, a Discord bot that can read messages aloud in voice channels.**
- Use \`/vote\` to earn ${VOTE_REWARD} bonus tokens for this server. Voting is optional.
- You can join my how-to-use server here: https://discord.gg/XMznfREnuH
- Use \`/privacy\` to read my privacy policy.
- Thank you for using me! If you have any questions or need assistance, feel free ask for help on that server.
`;
    await interaction.editReply(helpMessage);
  },
};
export default helpCommand;
