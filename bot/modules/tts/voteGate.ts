import type { TTSInput } from "../../types.ts";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type MessageCreateOptions,
} from "discord.js";
import type { DBGuildWithSettings } from "../../../supabase/models/guilds.ts";
import {
  getGuildLastVote,
  recordGuildVote,
} from "../../../supabase/models/guilds.ts";
import { getTopGgApi } from "../topGg.ts";

export function hasVoteFreeMessages(guild: DBGuildWithSettings): boolean {
  const count = guild.settings.logging.message_count;
  return Number.isSafeInteger(count) && count >= 0 && count < 10;
}

function voteInterval(guild: DBGuildWithSettings): number | null {
  const rules = guild.policy.filter(
    (rule) => rule.permission === "voteIntervalHours",
  );
  if (rules.length !== 1) throw new Error("Missing or ambiguous voting policy");
  const hours = rules[0].value;
  if (hours !== null && (!Number.isSafeInteger(hours) || hours <= 0))
    throw new Error("Invalid voting policy");
  return hours;
}

function isRecentVote(votedAt: string | null, hours: number): boolean {
  if (!votedAt) return false;
  const age = Date.now() - Date.parse(votedAt);
  return age >= 0 && age < hours * 60 * 60 * 1000;
}

export async function canUseTtsAfterVoteCheck(
  message: TTSInput,
  guild: DBGuildWithSettings,
): Promise<boolean> {
  const hours = voteInterval(guild);
  if (hours === null || hasVoteFreeMessages(guild)) return true;
  if (isRecentVote(await getGuildLastVote(guild.id), hours)) return true;
  const topGgApi = getTopGgApi();
  if (!topGgApi) throw new Error("TOPGG_TOKEN is required to verify TTS votes");
  const vote = await topGgApi.getVote(message.author.id);
  if (!vote) return false;
  const votedAt = vote.votedAt.toISOString();
  if (!isRecentVote(votedAt, hours)) return false;
  await recordGuildVote(guild.id, votedAt);
  return true;
}

export function voteRequiredMessage(
  botId: string,
  guild: DBGuildWithSettings,
): MessageCreateOptions {
  const hours = voteInterval(guild);
  const duration = hours === 7 * 24 ? "7 days" : `${hours} hours`;
  const embed = new EmbedBuilder()
    .setColor(0xffb347)
    .setTitle("Support Lerche by voting")
    .setDescription(
      [
        `One member’s vote unlocks TTS for everyone in this server for ${duration}.`,
        "",
        "After voting, that member should send a TTS message or run `/t` here so Lerche can verify the vote. Everyone can then use TTS until the vote expires.",
      ].join("\n"),
    );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setLabel("Vote for Lerche")
      .setStyle(ButtonStyle.Link)
      .setURL(`https://top.gg/bot/${botId}/vote`),
  );

  return { embeds: [embed], components: [row] };
}
