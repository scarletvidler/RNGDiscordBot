import type { TTSInput } from "../../types.ts";
import { getCleanDisplayName, getCleanName } from "../../helpers/getClean.ts";

export default function validateMessageContent(message: TTSInput): string {
  try {
    const CUSTOM_EMOJI_REGEX = /<a?:[A-Za-z0-9_]+:\d+>/g;
    let content = message.content.trim();
    content = content.replace(/\n/g, " ");

    content = content.replace(CUSTOM_EMOJI_REGEX, (match) => {
      const emoji = match.split(":")[1].split(":")[0];
      return `:${emoji}:`;
    });

    message.mentions.users.forEach((user) => {
      const name = getCleanName(user);
      content = content.replace(`<@${user.id}>`, name);
    });

    const urlRegex = /(https?:\/\/[^\s]+)/g;
    content = content.replace(urlRegex, (match) => {
      const url = new URL(match);
      return `A link to $${url.hostname} was sent by ${getCleanDisplayName(message.member ?? message.author.username)}`;
    });

    return content;
  } catch {
    // Parsing errors may include message text; never log or repeat them.
    throw new Error("Could not process this message.");
  }
}
