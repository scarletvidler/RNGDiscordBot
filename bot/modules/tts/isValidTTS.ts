import type { TTSInput } from "../../types.ts";
import ClientInstance from "../ClientInstance.ts";
import isRosie from "../../helpers/isRosie.ts";
import { refreshGuildState } from "../refreshGuildState.ts";
import { can, useTextLength } from "../../iam/permissions.ts";

export default async function isValidTTS(message: TTSInput): Promise<boolean> {
  const guild = ClientInstance.installedGuilds.find(
    (g) => g.id === message.guildId,
  );
  const ttsChannel = guild?.settings.tts.tts_channel_name || "tts";
  const ttsChannelIds = guild?.settings.tts.tts_channel_ids;
  const roomPrefixEnabled = guild?.settings.tts.room_prefix_enabled ?? false;

  if (message.pinned) return false;
  if (!guild?.settings.tts.setup_completed_at) return false;

  if (roomPrefixEnabled) {
    if (!message.commandInteraction) return false;
  } else if (
    ttsChannelIds
      ? !ttsChannelIds.includes(message.channel.id)
      : message.channel.name !== ttsChannel
  ) {
    return false;
  }

  if (shouldIgnoreMessage(message.content)) {
    if (message.commandInteraction)
      throw new Error(
        "That text contains a mention or marker Lerche does not read.",
      );
    return false;
  }

  const listenRoleId = guild.settings.tts.listen_role_id;
  const canUseTTS =
    listenRoleId === message.guildId ||
    (listenRoleId !== null &&
      message.member?.roles.cache.has(listenRoleId) === true) ||
    (listenRoleId === null &&
      message.member?.roles.cache.some(
        (role) => role.name === "Lerche Listens",
      )) ||
    (message.member !== null && isRosie(message.member));

  if (!canUseTTS) {
    console.log(
      `User ${message.author.username} from guild ${message.guild?.name} does not have the configured TTS role ${listenRoleId}.`,
    );
    throw new Error("You do not have the role required to use TTS.");
  }

  const ttsContent = message.content.trim();

  if (ttsContent.length === 0) {
    if (hasAnyImage(message)) {
      return false;
    } else {
      throw new Error("TTS message cannot be empty.");
    }
  }
  if (message.member?.id !== ClientInstance.ownerId) {
    await refreshGuildState(guild).catch(() => {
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

function messageHasImages(message: TTSInput): boolean {
  return (
    message.attachments?.some((attachment) =>
      attachment.contentType?.includes("image"),
    ) ?? false
  );
}

function hasEmbeddedImage(message: TTSInput): boolean {
  return (
    message.embeds?.some((embed) => Boolean(embed.image || embed.thumbnail)) ??
    false
  );
}

function hasAnyImage(message: TTSInput): boolean {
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
