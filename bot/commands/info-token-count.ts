import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import { BotCommand } from "../types.ts";
import { getGuildTokenState } from "../../supabase/models/guildTokens.ts";
import { getGuildPolicy } from "../../supabase/models/guildPolicy.ts";

const planNames: Record<string, string> = {
  freeGuild: "Free",
  liteGuild: "Lite",
  starterGuild: "Starter",
  basicGuild: "Basic",
  plusGuild: "Plus",
};

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("info-token-count")
    .setDescription("Shows this server's current plan and TTS token balance."),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, _client, guild) {
    await interaction.deferReply();
    const embed = new EmbedBuilder().setColor(0xe74c3c);
    const [state, policy] = await Promise.all([
      getGuildTokenState(guild.id),
      getGuildPolicy(guild.id),
    ]);
    if (!state || state.id !== guild.id)
      throw new Error("Guild token balance is unavailable");
    const planName = planNames[policy.policy_name];
    if (!planName) throw new Error("Guild plan is unavailable");
    const tokenBalance = Math.max(state.token_balance, 0);
    const message = `**Current Plan:** ${planName}\n**Available Balance:** ${tokenBalance.toLocaleString()} Lerche Tokens.`;

    embed.setTitle("TTS Token Usage");
    embed.setDescription(
      state.managed_plan && state.has_active_subscription
        ? `${message}\nThis server has an active subscription.`
        : message,
    );
    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
