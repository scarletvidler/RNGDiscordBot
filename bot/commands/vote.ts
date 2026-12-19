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
  "This server has reached its monthly vote limit. You can claim again on the **1st at midnight UTC**.";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("vote")
    .setDescription(
      process.env.CLIENT_ID === betaBotId
        ? "Owner only. Test a vote using this server’s beta balance."
        : `Vote on Top.gg and claim ${VOTE_REWARD} shared tokens for this server.`,
    ),
  async execute(interaction, client, guild) {
    if (!interaction.inCachedGuild() || interaction.guildId !== guild.id)
      return;
    const beta = interaction.applicationId === betaBotId;
    if (beta && interaction.user.id !== client.ownerId) {
      await interaction.reply({
        content: "Only Lerche’s owner can test votes on beta.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const testToken = process.env.TOPGG_VOTE_TEST_TOKEN?.trim();
    const api = beta && testToken ? new TopGgApi(testToken) : getTopGgApi();
    if (!api) {
      await interaction.reply({
        content:
          "Vote rewards are offline for now. You can still use TTS with the tokens you have.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply(beta ? { flags: MessageFlags.Ephemeral } : {});
    // Discord keeps the original reply's visibility when editing it.
    async function replacePrompt(content: string, ephemeral: boolean) {
      if (ephemeral === beta) {
        await interaction.editReply({ content, components: [] });
      } else {
        await interaction.deleteReply();
        await interaction.followUp({
          content,
          flags: ephemeral ? MessageFlags.Ephemeral : undefined,
        });
      }
    }
    const earned = await getVoteEarnings(guild.id).catch(() => null);
    if (earned === null) {
      await replacePrompt(
        "I couldn’t check this server’s rewards. Try `/vote` again in a moment.",
        true,
      );
      return;
    }
    if (earned + VOTE_REWARD > MONTHLY_VOTE_CAP) {
      await replacePrompt(limitReached, false);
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
        ? "Test your existing vote here. Only this server’s **beta balance** will change."
        : [
            `**${earned.toLocaleString("en-US")} / ${MONTHLY_VOTE_CAP.toLocaleString("en-US")}** shared bonus tokens earned this month (UTC)`,
            "1. Vote for me on **Top.gg**.",
            `2. Come back and press **Claim ${VOTE_REWARD} tokens** while your vote is active.`,
            "Voting is optional. Each vote rewards one server.",
          ].join("\n"),
      components: [buttons],
    });
    const claim = await message
      .awaitMessageComponent({
        componentType: ComponentType.Button,
        filter: (button) => {
          if (button.customId !== id || button.guildId !== guild.id)
            return false;
          if (button.user.id === interaction.user.id) return true;
          void button
            .reply({
              content: "Run `/vote` to claim your own vote.",
              flags: MessageFlags.Ephemeral,
            })
            .catch(() => undefined);
          return false;
        },
        time: 10 * 60_000,
      })
      .catch(() => null);
    if (!claim) {
      await replacePrompt(
        "This button expired. Run `/vote` again to claim an active vote.",
        true,
      );
      return;
    }

    await claim.reply({
      content: "I’m checking your vote…",
      flags: MessageFlags.Ephemeral,
    });
    await interaction.editReply({ components: [] }).catch(() => undefined);
    let content: string;
    let announce = false;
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
          "I can’t see an active vote yet. Just voted? Wait a moment, then try `/vote` again.";
      } else {
        const { status, state } = await claimVote(
          guild.id,
          interaction.user.id,
          vote,
        );
        applyGuildTokenState(guild, state);
        announce = status === "full" || status === "credited";
        if (status === "full") {
          content = limitReached;
        } else if (status === "claimed") {
          content =
            "You’ve already used this vote. Each vote can reward just one server.";
        } else {
          content = `Thanks for voting! I’ve added **${VOTE_REWARD} Lerche Tokens** to this server.\n**Shared balance** · ${state.token_balance.toLocaleString("en-US")} tokens`;
        }
      }
    } catch {
      content =
        "I couldn’t confirm your reward. Try `/vote` again shortly. The same vote won’t count twice.";
      announce = false;
    }
    if (announce) {
      await replacePrompt(content, false);
      await claim.deleteReply().catch(() => undefined);
    } else {
      await claim.editReply(content);
      await interaction.deleteReply().catch(() => undefined);
    }
  },
};

export default command;
