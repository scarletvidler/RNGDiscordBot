import { EmbedBuilder, type MessageCreateOptions } from "discord.js";
import { DBGuildWithSettings } from "../../supabase/models/guilds.ts";

export const TOKEN_WARNING_START = 100;
const SUPPORT_GIF_URL = "https://c.tenor.com/Q70pTPV9w6YAAAAC/tenor.gif";
const TOKEN_HELP =
  "Use `/vote` to earn bonus tokens for this server. An admin can check your plan and balance with `/info-token-count`.\n\n[Compare plans](https://www.lerche.app/pricing) · [Open my Discord store](https://discord.com/discovery/applications/1511773768438251660/store)";

export function usageMessage(
  totalUsage: number,
  guild: DBGuildWithSettings,
): MessageCreateOptions {
  const allowance = guild.settings.logging.token_limit;
  const remainingTokens = Math.max(allowance - totalUsage, 0);
  if (remainingTokens === 0) return usageLimitReachedMessage(guild);

  const embed = new EmbedBuilder()
    .setColor(0xffb347)
    .setTitle("Running low on tokens")
    .setDescription(
      `Your server has **${remainingTokens.toLocaleString()} Lerche Token${remainingTokens === 1 ? "" : "s"}** left. I’ll pause reading messages when you run out.\n\n${TOKEN_HELP}`,
    )
    .addFields({
      name: "📊 Total tokens used",
      value: totalUsage.toLocaleString(),
      inline: true,
    })
    .setImage(SUPPORT_GIF_URL);

  return { embeds: [embed] };
}

export function usageLimitReachedMessage(
  guild: DBGuildWithSettings,
): MessageCreateOptions {
  const totalUsage = guild.settings.logging.token_total_usage;
  const embed = new EmbedBuilder()
    .setColor(0xe74c3c)
    .setTitle("TTS is paused")
    .setDescription(
      `Your server has run out of Lerche Tokens. I’ll be able to read messages again as soon as you have more.\n\n${TOKEN_HELP}`,
    )
    .addFields({
      name: "📊 Total tokens used",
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
