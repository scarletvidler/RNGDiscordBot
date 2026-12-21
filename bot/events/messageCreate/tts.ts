import type { ExtendedClient, TTSInput } from "../../types.ts";
import invariant from "tiny-invariant";
import isValidTTS, {
  TTSValidationError,
} from "../../modules/tts/isValidTTS.ts";
import { getCleanDisplayName } from "../../helpers/getClean.ts";
import {
  blockedReply,
  containsBannedWord,
} from "../../modules/tts/bannedWords.ts";
import validateMessageContent from "../../modules/tts/validate.ts";
import { TTSInstance } from "../../modules/tts/TTSInstance.ts";
import { setUpExtendedGuild } from "../../modules/startGuilds.ts";
import {
  hasReachedUsageLimit,
  usageLimitReachedMessage,
} from "../../modules/supportMessages.ts";
import { getErrorMessage } from "../../helpers/errors.ts";
import { refreshGuildState } from "../../modules/refreshGuildState.ts";
import { replyToTtsMessage } from "./replyToTtsMessage.ts";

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

      let text = validateMessageContent(message);
      if (guild.settings.tts.tts_say_users_name && message.member) {
        text = `${getCleanDisplayName(message.member)} says: ${text}`;
      }

      const command = message.commandInteraction;
      if (
        containsBannedWord(message.content) ||
        (text !== message.content && containsBannedWord(text)) ||
        (command && containsBannedWord(message.author.username))
      ) {
        await replyToTtsMessage(message, blockedReply);
        return;
      }

      if (hasReachedUsageLimit(guild)) {
        await replyToTtsMessage(
          message,
          usageLimitReachedMessage(guild, "request"),
        );
        return;
      }

      if (command) {
        await command.editReply({
          content: `**@${message.author.username}** · ${message.content}`,
          allowedMentions: { parse: [] },
        });
      }
      const tts = await TTSInstance.create(message, guild, client);
      await tts.run(text);
    } catch (error) {
      console.error("Error processing TTS message:", error);
      await replyToTtsMessage(
        message,
        "Something went wrong while I was handling your message. Please try again later.",
      );
    }
  } catch (error) {
    console.error("TTS validation error:", getErrorMessage(error));
    await replyToTtsMessage(
      message,
      error instanceof TTSValidationError
        ? error.message
        : "I couldn’t check that message. Please try again in a moment.",
    );
  }
}
