import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { setTimeout as delay } from "node:timers/promises";
import { Api as TopGgApi } from "@top-gg/sdk";
import {
  claimVote,
  getVoteEarnings,
  MONTHLY_VOTE_CAP,
  VOTE_REWARD,
} from "../../supabase/models/guildTokens.ts";
import { applyGuildTokenState } from "../modules/refreshGuildState.ts";
import { betaBotId, getTopGgApi } from "../modules/topGg.ts";
import type { BotCommand } from "../types.ts";

const limitReached =
  "This server can’t claim another vote reward this month. The limit resets on the first at midnight UTC.";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("vote")
    .setDescription(
      process.env.CLIENT_ID === betaBotId
        ? "Owner only. Test an existing Lerche vote against the beta balance."
        : `Vote for Lerche on Top.gg and claim ${VOTE_REWARD} bonus tokens for this server.`,
    ),
  async execute(interaction, client, guild) {
    if (!interaction.inCachedGuild() || interaction.guildId !== guild.id)
      return;
    const beta = interaction.applicationId === betaBotId;
    if (beta && interaction.user.id !== client.ownerId) {
      await interaction.reply({
        content: "Vote testing on beta is only available to Lerche’s owner.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const testToken = process.env.TOPGG_VOTE_TEST_TOKEN?.trim();
    const api = beta && testToken ? new TopGgApi(testToken) : getTopGgApi();
    if (!api) {
      await interaction.reply({
        content:
          "Vote rewards are unavailable right now. You can still use TTS with your existing tokens.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const earned = await getVoteEarnings(guild.id).catch(() => null);
    if (earned === null || earned + VOTE_REWARD > MONTHLY_VOTE_CAP) {
      await interaction.editReply(
        earned === null
          ? "I couldn’t check this server’s rewards. Please try again in a moment."
          : limitReached,
      );
      return;
    }

    const id = `claim-vote:${interaction.id}`;
    const buttons = new ActionRowBuilder<ButtonBuilder>();
    if (!beta) {
      buttons.addComponents(
        new ButtonBuilder()
          .setLabel("Vote on Top.gg")
          .setStyle(ButtonStyle.Link)
          .setURL(`https://top.gg/bot/${interaction.applicationId}/vote`),
      );
    }
    buttons.addComponents(
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(`Claim ${VOTE_REWARD} tokens`)
        .setStyle(ButtonStyle.Primary),
    );
    const message = await interaction.editReply({
      content: beta
        ? "Test your existing Lerche vote. This claim only affects this server’s beta balance."
        : `Vote for me on Top.gg, then press **Claim ${VOTE_REWARD} tokens** here while your vote is active. Each vote can help one server.\n\nThis server has earned **${earned.toLocaleString("en-US")} of ${MONTHLY_VOTE_CAP.toLocaleString("en-US")} bonus tokens** this month (UTC). Everyone shares them. Voting is optional.`,
      components: [buttons],
    });
    const claim = await message
      .awaitMessageComponent({
        componentType: ComponentType.Button,
        filter: (button) =>
          button.customId === id &&
          button.user.id === interaction.user.id &&
          button.guildId === guild.id,
        time: 10 * 60_000,
      })
      .catch(() => null);
    if (!claim) {
      await interaction.editReply({
        content: "Run `/vote` again to claim your active vote.",
        components: [],
      });
      return;
    }

    await claim.update({ content: "Checking your vote…", components: [] });
    let content: string;
    try {
      const vote = await Promise.race([
        api.getVote(interaction.user.id),
        delay(10_000, "timeout" as const, { ref: false }),
      ]);
      if (vote === "timeout") throw new Error("Top.gg timeout");
      const now = Date.now();
      if (
        !vote ||
        !(vote.votedAt.getTime() <= now && now < vote.expiresAt.getTime())
      ) {
        content =
          "I couldn’t find an active vote yet. If you just voted, wait a moment and run `/vote` again.";
      } else {
        const { status, state } = await claimVote(
          guild.id,
          interaction.user.id,
          vote,
        );
        applyGuildTokenState(guild, state);
        if (status === "full") {
          content = limitReached;
        } else if (status === "claimed") {
          content =
            "You’ve already claimed this vote. Each vote can reward one server once.";
        } else {
          content = `Thanks for voting! I added **${VOTE_REWARD} Lerche Tokens** to this server. You now have **${state.token_balance.toLocaleString("en-US")}** available to share.`;
        }
      }
    } catch {
      content =
        "I couldn’t confirm your reward right now. Please run `/vote` again in a moment. You won’t be credited twice.";
    }
    await interaction.editReply({ content });
  },
};

export default command;
