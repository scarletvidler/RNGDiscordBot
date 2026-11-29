import type { Message } from "discord.js";

export function isABotMessage(message: Message): boolean {
  return message.author.bot;
}
