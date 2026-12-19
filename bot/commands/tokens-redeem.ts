import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import type { BotCommand } from "../types.ts";
import { redeemAvailableGuildTopups } from "../modules/monetization.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("tokens-redeem")
    .setDescription(
      "Add your unclaimed token packs to this server’s shared balance.",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  requirements: {
    userPermissions: ["ManageGuild"],
  },
  async execute(interaction, client, guild) {
    // Verify the recipient permission here too; the shared command wrapper has
    // an owner override that must not change the buyer's redemption authority.
    if (
      !interaction.guildId ||
      interaction.guildId !== guild.id ||
      !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
    ) {
      await interaction.reply({
        content:
          "You need **Manage Server** permission to redeem token packs here.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const result = await redeemAvailableGuildTopups(
        client,
        interaction.user.id,
        guild.id,
      );
      if (result.redeemed === 0) {
        await interaction.editReply(
          result.failed === 0
            ? "You don’t have any token packs left to claim."
            : "I couldn’t redeem your packs yet. Try `/tokens-redeem` again in a moment.",
        );
        return;
      }
      const packs = `**${result.redeemed} token pack${result.redeemed === 1 ? "" : "s"}**`;
      await interaction.editReply(
        result.failed > 0
          ? `I’ve added ${packs} here. Run \`/tokens-redeem\` again to claim the rest.`
          : `I’ve added ${packs} to this server’s balance.`,
      );
    } catch {
      console.error("[monetization] could not redeem the buyer's token packs");
      await interaction.editReply(
        "I couldn’t finish checking your packs. It’s safe to retry `/tokens-redeem`. Each pack counts only once.",
      );
    }
  },
};

export default command;
