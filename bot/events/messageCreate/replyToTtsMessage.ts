import type { MessageReplyOptions } from "discord.js";
import type { TTSInput } from "../../types.ts";

// Notifications must not turn into another TTS error (and another reply).
export async function replyToTtsMessage(
  message: TTSInput,
  options: string | MessageReplyOptions,
): Promise<void> {
  try {
    if (message.commandInteraction) {
      await message.commandInteraction.editReply(
        typeof options === "string"
          ? options
          : {
              content: options.content,
              embeds: options.embeds,
              components: options.components,
              allowedMentions: { parse: [] },
            },
      );
    } else {
      await message.reply?.(options);
    }
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    // Do not log the REST error object: it can contain message payloads.
    console.warn("Could not send TTS reply", {
      guildId: message.guildId,
      channelId: message.channelId,
      messageId: message.id,
      code: typeof code === "number" ? code : undefined,
    });
  }
}
