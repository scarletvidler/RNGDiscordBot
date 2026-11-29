import type { Message } from "discord.js";
import type { BotEvent, ExtendedClient } from "../../types.ts";
import { tryHandleAnnouncement } from "./announcement.ts";
import { isABotMessage } from "./guards.ts";
import { handleTtsMessage } from "./tts.ts";
import { isGuildBanned } from "../../modules/canGuildUseLerche.ts";
import canSendMessage from "../../modules/permissions/middleware.ts";

const event: BotEvent<[Message<boolean>, ExtendedClient]> = {
  type: "messageCreate",
  execute: async (message, client) => {
    try {
      if (isABotMessage(message)) return;
      if (!message.inGuild()) return;
      if (await isGuildBanned(message.guildId, client)) return;
      if (await tryHandleAnnouncement(message, client)) return;

      const { allowed } = await canSendMessage(message);

      if (!allowed) {
        return; // Stop further execution if Lerche doesn't have the required permissions
      }

      await handleTtsMessage(message, client);
    } catch (error) {
      console.error("Error in messageCreate event:", error);
    }
  },
};

export default event;
