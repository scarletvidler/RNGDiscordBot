import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../../types.ts";
import { grantManualPlan } from "../../../supabase/models/manualPlans.ts";
import {
  invalidateGuildRuntimeState,
  refreshGuildState,
} from "../../modules/refreshGuildState.ts";

const SUPPORT_GUILD_ID = "1179157503766962176";

const command: BotCommand = {
  guildId: SUPPORT_GUILD_ID,
  data: new SlashCommandBuilder()
    .setName("grant-subscription")
    .setDescription("Give a server one month of a subscription plan.")
    .addStringOption((option) =>
      option
        .setName("guild_id")
        .setDescription("The server receiving the subscription.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("plan")
        .setDescription("The subscription plan to grant.")
        .addChoices(
          { name: "Lite", value: "liteGuild" },
          { name: "Starter", value: "starterGuild" },
          { name: "Basic", value: "basicGuild" },
          { name: "Plus", value: "plusGuild" },
        )
        .setRequired(true),
    ),
  requirements: { userPermissions: ["Administrator"] },
  async execute(interaction, client) {
    await interaction.deferReply();
    if (
      interaction.guildId !== SUPPORT_GUILD_ID ||
      interaction.user.id !== client.ownerId
    ) {
      await interaction.editReply(
        "Only Lerche's owner can grant subscriptions from the support server.",
      );
      return;
    }

    const guildId = interaction.options.getString("guild_id", true);
    const policyName = interaction.options.getString("plan", true);
    if (!/^[0-9]{1,20}$/.test(guildId)) {
      await interaction.editReply("Provide a valid server ID.");
      return;
    }
    const guild = client.installedGuilds.find((entry) => entry.id === guildId);
    if (!guild) {
      await interaction.editReply(
        "Lerche must be installed in that server before granting a subscription.",
      );
      return;
    }

    let grant;
    try {
      grant = await grantManualPlan(
        guildId,
        policyName,
        interaction.user.id,
        interaction.id,
      );
    } catch {
      await interaction.editReply(
        "Could not grant the subscription: the request failed. Check the server’s access before retrying.",
      );
      return;
    }
    invalidateGuildRuntimeState(guild);
    let refreshNotice = "";
    try {
      await refreshGuildState(guild);
    } catch {
      refreshNotice =
        " The grant is saved; access will refresh on the server's next request.";
    }
    const expiry = Math.floor(Date.parse(grant.ends_at) / 1000);
    await interaction.editReply(
      `Granted **${grant.policy_name}** to server **${guildId}** with **${grant.quantity.toLocaleString()} Lerche Tokens**, until <t:${expiry}:F>. This is a manual grant; no payment was taken and it will not automatically renew.${refreshNotice}`,
    );
  },
};

export default command;
