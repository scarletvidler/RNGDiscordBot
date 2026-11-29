import { Message } from "discord.js";
import ClientInstance from "../ClientInstance.ts";
import isRosie from "../../helpers/isRosie.ts";
import { refreshGuildState } from "../refreshGuildState.ts";
import { can, useTextLength } from "../../iam/permissions.ts";

export default async function isValidTTS(
  message: Message<true>,
): Promise<boolean> {
  const guild = ClientInstance.installedGuilds.find(
    (g) => g.id === message.guildId,
  );
  const ttsChannel = guild?.settings.tts.tts_channel_name || "tts";
  const ttsChannelId = guild?.settings.tts.tts_channel_id;
  const roomPrefixEnabled = guild?.settings.tts.room_prefix_enabled ?? false;

  if (message.pinned) return false;
  if (!guild?.settings.tts.setup_completed_at) return false;

  if (roomPrefixEnabled) {
    if (!/^\/t(?:\s+|$)/i.test(message.content.trim())) return false;
  } else if (
    ttsChannelId
      ? message.channel.id !== ttsChannelId
      : message.channel.name !== ttsChannel
  ) {
    return false;
  }

  if (shouldIgnoreMessage(message.content)) return false;

  const listenRoleId = guild.settings.tts.listen_role_id;
  const canUseTTS =
    listenRoleId === message.guildId ||
    (listenRoleId !== null &&
      message.member?.roles.cache.has(listenRoleId) === true) ||
    (listenRoleId === null &&
      message.member?.roles.cache.some(
        (role) => role.name === "Lerche Listens",
      )) ||
    isRosie(message.member as any);

  if (!canUseTTS) {
    console.log(
      `User ${message.author.username} from guild ${message.guild?.name} does not have the configured TTS role ${listenRoleId}.`,
    );
    throw new Error("You do not have the role required to use TTS.");
  }

  const ttsContent = getTTSContent(message.content, roomPrefixEnabled);

  if (ttsContent.length === 0) {
    if (hasAnyImage(message)) {
      return false;
    } else {
      throw new Error("TTS message cannot be empty.");
    }
  }
  if (message.member?.id !== ClientInstance.ownerId) {
    await refreshGuildState(guild, message.client.application!.id).catch(() => {
      throw new Error(
        "Could not verify this server's package. Please try again shortly.",
      );
    });
    if (!can(guild, useTextLength(ttsContent.length))) {
      const maxLength = guild.policy.find(
        (rule) => rule.permission === "maxCharacters",
      )?.value;
      throw new Error(
        `TTS message exceeds maximum length of ${maxLength} characters.`,
      );
    }
  }

  return true;
}

function getTTSContent(content: string, roomPrefixEnabled: boolean): string {
  const trimmed = content.trim();
  if (!roomPrefixEnabled) return trimmed;
  return trimmed.replace(/^\/t(?:\s+|$)/i, "").trim();
}

function messageHasImages(message: Message<true>): boolean {
  return message.attachments.some((attachment) =>
    attachment.contentType?.includes("image"),
  );
}

function hasEmbeddedImage(message: Message<true>): boolean {
  return message.embeds.some((embed) =>
    Boolean(embed.image || embed.thumbnail),
  );
}

function hasAnyImage(message: Message<true>): boolean {
  return messageHasImages(message) || hasEmbeddedImage(message);
}

export function shouldIgnoreMessage(content: string): boolean {
  try {
    const ignoredWords = ["@everyone", "@here", "lIgnore", "lignore"];
    return ignoredWords.some((word) => content.includes(word));
  } catch (error) {
    console.error("Error checking if message should be ignored:", error);
    return false;
  }
}
