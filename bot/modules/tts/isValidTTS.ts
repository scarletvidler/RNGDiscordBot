import type { TTSInput } from "../../types.ts";
import ClientInstance from "../ClientInstance.ts";
import isRosie from "../../helpers/isRosie.ts";
import { refreshGuildState } from "../refreshGuildState.ts";
import { can, useTextLength } from "../../iam/permissions.ts";

export class TTSValidationError extends Error {}

export default async function isValidTTS(message: TTSInput): Promise<boolean> {
  const guild = ClientInstance.installedGuilds.find(
    (g) => g.id === message.guildId,
  );
  if (message.pinned) return false;
  if (!guild?.settings.tts.setup_completed_at) return false;

  const settings = guild.settings.tts;
  if (message.commandInteraction) {
    if (!settings.room_prefix_enabled || settings.t_prefix_enabled)
      return false;
  } else if (message.prefixed) {
    if (!settings.t_prefix_enabled || !message.content) return false;
  } else {
    if (settings.room_prefix_enabled) return false;
    const listening = settings.tts_channel_ids
      ? settings.tts_channel_ids.includes(message.channel.id)
      : message.channel.name === (settings.tts_channel_name || "tts");
    if (!listening) return false;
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
    (message.member !== null && isRosie(message.member));

  if (!canUseTTS) {
    console.log(
      `User ${message.author.username} from guild ${message.guild?.name} does not have the configured TTS role ${listenRoleId}.`,
    );
    throw new TTSValidationError(
      "You need a specific role to use TTS here. Ask an admin which one.",
    );
  }

  const ttsContent = message.content.trim();

  if (ttsContent.length === 0) {
    if (hasAnyImage(message)) {
      return false;
    } else {
      throw new TTSValidationError(
        "TTS validation failed: TTS message cannot be empty.",
      );
    }
  }
  if (message.member?.id !== ClientInstance.ownerId) {
    await refreshGuildState(guild).catch(() => {
      throw new TTSValidationError(
        "I couldn’t check this server’s plan. Try again in a moment.",
      );
    });
    if (!can(guild, useTextLength(ttsContent.length))) {
      const maxLength = guild.policy.find(
        (rule) => rule.permission === "maxCharacters",
      )?.value;
      throw new TTSValidationError(
        `Please shorten your message to **${maxLength} characters** or fewer, or split it into parts.`,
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
  return (
    content.includes("@everyone") ||
    content.includes("@here") ||
    /lignore/i.test(content)
  );
}
