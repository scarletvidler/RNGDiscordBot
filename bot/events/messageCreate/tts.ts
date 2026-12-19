import type { ExtendedClient, TTSInput } from "../../types.ts";
import invariant from "tiny-invariant";
import type { DBGuildWithSettings } from "../../../supabase/models/guilds.ts";
import { keyedQueue } from "../../helpers/keyedQueue.ts";
import isValidTTS from "../../modules/tts/isValidTTS.ts";
import { TTSInstance } from "../../modules/tts/TTSInstance.ts";
import { setUpExtendedGuild } from "../../modules/startGuilds.ts";
import {
  hasReachedUsageLimit,
  usageLimitReachedMessage,
} from "../../modules/supportMessages.ts";
import { getErrorMessage } from "../../helpers/errors.ts";
import { refreshGuildState } from "../../modules/refreshGuildState.ts";
import { replyToTtsMessage } from "./replyToTtsMessage.ts";
import { ensureVotingAccess } from "./votingAccess.ts";
import { hasVoteFreeMessages } from "../../modules/tts/voteGate.ts";

async function playIfAllowed(
  message: TTSInput,
  guild: DBGuildWithSettings,
  client: ExtendedClient,
): Promise<void> {
  if (hasReachedUsageLimit(guild)) {
    await replyToTtsMessage(message, usageLimitReachedMessage(guild));
    return;
  }
  if (!(await ensureVotingAccess(message, guild))) return;

  const tts = await TTSInstance.create(message, guild, client);
  await tts.run();
}

function readPrefix(message: TTSInput): TTSInput {
  if (message.commandInteraction || !/^\/t(?:\s|$)/i.test(message.content))
    return message;

  // Discord caches the original message. Keep its content intact.
  return {
    id: message.id,
    guild: message.guild,
    guildId: message.guildId,
    channel: message.channel,
    channelId: message.channelId,
    client: message.client,
    author: message.author,
    member: message.member,
    mentions: message.mentions,
    pinned: message.pinned,
    reply: message.reply?.bind(message),
    content: message.content.slice(2).trim(),
    prefixed: true,
  };
}

export async function handleTtsMessage(
  input: TTSInput,
  client: ExtendedClient,
): Promise<void> {
  const message = readPrefix(input);
  try {
    if (!(await isValidTTS(message))) return;

    try {
      let guild = client.installedGuilds.find((g) => g.id === message.guildId);
      if (!guild) {
        console.error(
          `Guild not found for message: ${message.id}, guildId: ${message.guildId}`,
        );
        guild = await setUpExtendedGuild(message.guild, client);
        invariant(guild, "Guild not found in installedGuilds");
      } else {
        // Refresh mutable runtime fields at most once per minute per guild.
        await refreshGuildState(guild);
      }

      // Two simultaneous requests must not both take the tenth message.
      if (hasVoteFreeMessages(guild)) {
        await keyedQueue.run(`tts:intro:${guild.id}`, () =>
          playIfAllowed(message, guild, client),
        );
      } else {
        await playIfAllowed(message, guild, client);
      }
    } catch (error) {
      console.error("Error processing TTS message:", error);
      await replyToTtsMessage(
        message,
        "There was an error processing your TTS message. Please try again later.",
      );
    }
  } catch (error) {
    console.error("TTS validation error:", getErrorMessage(error));
    await replyToTtsMessage(
      message,
      `TTS validation failed: ${getErrorMessage(error)}`,
    );
  }
}
