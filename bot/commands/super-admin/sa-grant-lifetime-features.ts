import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../../types.ts";
import { grantLifetimeFeatures } from "../../../supabase/models/guildPolicy.ts";
import {
  invalidateGuildRuntimeState,
  refreshGuildState,
} from "../../modules/refreshGuildState.ts";

const SUPPORT_GUILD_ID = "1179157503766962176";

const command: BotCommand = {
  guildId: SUPPORT_GUILD_ID,
  data: new SlashCommandBuilder()
    .setName("grant-lifetime-features")
    .setDescription(
      "Give a server permanent Plus features without a token subscription.",
    )
    .addStringOption((option) =>
      option
        .setName("guild_id")
        .setDescription("The server receiving lifetime feature access.")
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
        "Only Lerche's owner can grant lifetime features from the support server.",
      );
      return;
    }

    const guildId = interaction.options.getString("guild_id", true);
    if (!/^[0-9]{1,20}$/.test(guildId)) {
      await interaction.editReply("Provide a valid server ID.");
      return;
    }
    const guild = client.installedGuilds.find((entry) => entry.id === guildId);
    if (!guild) {
      await interaction.editReply(
        "Lerche must be installed in that server before granting lifetime features.",
      );
      return;
    }

    try {
      await grantLifetimeFeatures(guildId, interaction.user.id);
    } catch {
      await interaction.editReply(
        "Could not grant lifetime features: the request failed. Check the server’s access before retrying.",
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
    await interaction.editReply(
      `Server **${guildId}** now has **Legacy Supporter** access: permanent Plus features, including future Plus feature changes. This grants no tokens or subscription, and leaves existing token allowances unchanged. Speech still requires tokens.${refreshNotice}`,
    );
  },
};

export default command;
