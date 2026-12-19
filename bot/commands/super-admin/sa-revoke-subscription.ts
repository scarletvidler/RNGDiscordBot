import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../../types.ts";
import { revokeManualPlan } from "../../../supabase/models/manualPlans.ts";
import { getErrorMessage } from "../../helpers/errors.ts";
import {
  invalidateGuildRuntimeState,
  refreshGuildState,
} from "../../modules/refreshGuildState.ts";

const SUPPORT_GUILD_ID = "1179157503766962176";

const command: BotCommand = {
  guildId: SUPPORT_GUILD_ID,
  data: new SlashCommandBuilder()
    .setName("revoke-subscription")
    .setDescription("Remove a server's active manual subscription.")
    .addStringOption((option) =>
      option
        .setName("guild_id")
        .setDescription("The server losing the subscription.")
        .setRequired(true),
    ),
  requirements: { userPermissions: ["Administrator"] },
  async execute(interaction, client) {
    if (
      interaction.guildId !== SUPPORT_GUILD_ID ||
      interaction.user.id !== client.ownerId
    ) {
      await interaction.reply(
        "Only Lerche's owner can revoke subscriptions from the support server.",
      );
      return;
    }
    const guildId = interaction.options.getString("guild_id", true);
    if (!/^[0-9]{1,20}$/.test(guildId)) {
      await interaction.reply("Provide a valid server ID.");
      return;
    }
    const guild = client.installedGuilds.find((entry) => entry.id === guildId);
    if (!guild) {
      await interaction.reply(
        "Lerche must be installed in that server before revoking a subscription.",
      );
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await revokeManualPlan(guildId);
    } catch (error) {
      await interaction.editReply(
        `Could not revoke the subscription: ${getErrorMessage(error)}`,
      );
      return;
    }
    invalidateGuildRuntimeState(guild);
    let refreshNotice = "";
    try {
      await refreshGuildState(guild);
    } catch {
      refreshNotice = " Access will refresh on the server's next request.";
    }
    await interaction.editReply(
      `The active manual subscription for server **${guildId}** has been revoked. Remaining tokens from that grant were removed.${refreshNotice}`,
    );
  },
};

export default command;
