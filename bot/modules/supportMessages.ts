import { EmbedBuilder, type MessageCreateOptions } from "discord.js";
import type { DBGuildWithSettings } from "../../supabase/models/guilds.ts";
import {
  getVoteEarnings,
  MONTHLY_VOTE_CAP,
  VOTE_REWARD,
} from "../../supabase/models/guildTokens.ts";
import { getTopGgApi } from "./topGg.ts";

const REMINDER_INTERVAL = 1_000;

export async function voteReminder(
  guildId: string,
  totalUsage: number,
  tokensUsed: number,
): Promise<string | undefined> {
  const milestone = Math.floor(totalUsage / REMINDER_INTERVAL);
  if (
    milestone < 1 ||
    totalUsage - tokensUsed >= milestone * REMINDER_INTERVAL ||
    !getTopGgApi()
  )
    return;

  const earned = await getVoteEarnings(guildId).catch(() => null);
  if (earned == null || earned + VOTE_REWARD > MONTHLY_VOTE_CAP) return;

  const messages = [
    `Hey, did you know you can use \`/vote\` to vote for me on Top.gg? I’ll give your server **${VOTE_REWARD} Lerche Tokens** as a thank you! 💛`,
    `Fancy a top-up? 👋 Use \`/vote\` to vote for me and claim **${VOTE_REWARD} free tokens** for everyone here.`,
    `Voting helps more people find me on Top.gg! Use \`/vote\` and I’ll add **${VOTE_REWARD} tokens** to your server’s balance as a thank you. 🙂`,
  ];
  return messages[(milestone - 1) % messages.length];
}

export const TOKEN_WARNING_START = 100;
const SUPPORT_GIF_URL = "https://c.tenor.com/Q70pTPV9w6YAAAAC/tenor.gif";
const TOKEN_HELP = `Use \`/vote\` to see if you can top up your server with **${VOTE_REWARD} free tokens**. Admins can check the plan and balance with \`/info-token-count\`.\n\n[Compare plans](https://www.lerche.app/pricing) · [Discord store](https://discord.com/discovery/applications/1511773768438251660/store)`;

export function usageMessage(
  totalUsage: number,
  guild: DBGuildWithSettings,
): MessageCreateOptions {
  const allowance = guild.settings.logging.token_limit;
  const remainingTokens = Math.max(allowance - totalUsage, 0);
  if (remainingTokens === 0) return usageLimitReachedMessage(guild, "notice");

  const embed = new EmbedBuilder()
    .setColor(0xffb347)
    .setTitle("Running low on tokens")
    .setDescription(
      `This server has **${remainingTokens.toLocaleString()} Lerche Token${remainingTokens === 1 ? "" : "s"}** left. I’ll pause at zero.\n\n${TOKEN_HELP}`,
    )
    .addFields({
      name: "📊 Tokens used",
      value: totalUsage.toLocaleString(),
      inline: true,
    })
    .setImage(SUPPORT_GIF_URL);

  return { embeds: [embed] };
}

export function usageLimitReachedMessage(
  guild: DBGuildWithSettings,
  source: "notice" | "request",
): MessageCreateOptions {
  const totalUsage = guild.settings.logging.token_total_usage;
  const message =
    source === "notice"
      ? "This server is out of Lerche Tokens. I’ll be ready to read again when you have more."
      : "I can’t read this message because the server is out of Lerche Tokens. Try again when you have more.";
  const embed = new EmbedBuilder()
    .setColor(0xe74c3c)
    .setTitle("TTS is paused")
    .setDescription(`${message}\n\n${TOKEN_HELP}`)
    .addFields({
      name: "📊 Tokens used",
      value: totalUsage.toLocaleString(),
      inline: true,
    })
    .setImage(SUPPORT_GIF_URL);

  return { embeds: [embed] };
}

export function shouldSendUsageMessage(
  previousTotalUsage: number,
  nextTotalUsage: number,
  guild: DBGuildWithSettings,
): boolean {
  const allowance = guild.settings.logging.token_limit;
  const warningThreshold = allowance - TOKEN_WARNING_START;

  // Warn once when crossing into the final 100 tokens, including large messages.
  return (
    previousTotalUsage < warningThreshold && nextTotalUsage >= warningThreshold
  );
}

export function hasReachedUsageLimit(guild: DBGuildWithSettings): boolean {
  const allowance = guild.settings.logging.token_limit;
  const totalUsage = guild.settings.logging.token_total_usage;
  return totalUsage >= allowance;
}
