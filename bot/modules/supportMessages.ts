import { EmbedBuilder, type MessageCreateOptions } from "discord.js";
import type { DBGuildWithSettings } from "../../supabase/models/guilds.ts";
import {
  getVoteEarnings,
  MONTHLY_VOTE_CAP,
  VOTE_REWARD,
} from "../../supabase/models/guildTokens.ts";
import { getTopGgApi } from "./topGg.ts";

const REMINDER_INTERVAL = 1_000;
const REMINDER_COOLDOWN = 24 * 60 * 60 * 1_000;
const nextReminder = new WeakMap<DBGuildWithSettings, number>();

export async function voteReminder(
  guild: DBGuildWithSettings,
  totalUsage: number,
  tokensUsed: number,
): Promise<string | undefined> {
  const milestone = Math.floor(totalUsage / REMINDER_INTERVAL);
  if (
    milestone < 1 ||
    totalUsage - tokensUsed >= milestone * REMINDER_INTERVAL ||
    Date.now() < (nextReminder.get(guild) ?? 0) ||
    !getTopGgApi()
  )
    return;

  // Reserve the slot before checking earnings so concurrent channels share it.
  nextReminder.set(guild, Date.now() + REMINDER_COOLDOWN);
  const earned = await getVoteEarnings(guild.id).catch(() => null);
  if (earned == null || earned + VOTE_REWARD > MONTHLY_VOTE_CAP) return;

  const amount = (milestone * REMINDER_INTERVAL).toLocaleString("en-US");
  const messages = [
    `Hey, you’ve used **${amount} tokens** together! 👋 Want to top up? Use \`/vote\` to add **${VOTE_REWARD} free tokens** for everyone here.`,
    `You’ve kept me busy! 😄 That’s **${amount} tokens** used. Anyone here can run \`/vote\` and earn **${VOTE_REWARD} tokens** for the server.`,
    `That’s **${amount} tokens** used so far! Voting helps more people find me on Top.gg. Run \`/vote\` to claim **${VOTE_REWARD} tokens** for everyone here. 💛`,
  ];
  return messages[(milestone - 1) % messages.length];
}

export const TOKEN_WARNING_START = 100;
const SUPPORT_GIF_URL = "https://c.tenor.com/Q70pTPV9w6YAAAAC/tenor.gif";
const TOKEN_HELP =
  "Check `/vote` to see if you can still earn bonus tokens this month. Admins can check the plan and balance with `/info-token-count`.\n\n[Compare plans](https://www.lerche.app/pricing) · [Discord store](https://discord.com/discovery/applications/1511773768438251660/store)";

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
