import { escapeMarkdown, type Guild, type User } from "discord.js";
import {
  canLerchePerformAction,
  PermissionName,
} from "../../modules/permissions/index.ts";

const supportLink =
  "Need a hand? [Join my support server](<https://discord.gg/NZWJvdsMKn>)";

export async function sendWelcomeMessage(guild: Guild): Promise<void> {
  if (!guild.systemChannel) return;
  try {
    const result = await canLerchePerformAction(
      guild,
      [PermissionName.SendMessages, PermissionName.ViewChannel],
      guild.systemChannel,
    );
    if (!result.allowed) {
      console.warn(
        `Lerche does not have permission to send messages in the system channel of guild "${guild.name}". Skipping system channel welcome message.`,
      );
      return;
    }

    await guild.systemChannel.send(
      [
        "**Hey everyone, I’m Lerche!** 👋",
        "Feel like typing instead of talking? I can read your messages out loud in voice chat.",
        "An admin can run `/tts-install` to get me set up.",
        supportLink,
      ].join("\n\n"),
    );
  } catch (error) {
    console.error(
      `Failed to send message to system channel in guild ${guild.id} (${guild.name}):`,
      error,
    );
  }
}

export async function sendWelcomeMessageToOwner(
  guild: Guild,
  user: User,
): Promise<boolean> {
  if (!user) return false;
  try {
    await user.send(
      [
        `Hey! 👋 I’ve just joined **${escapeMarkdown(guild.name)}**. Thanks for having me!`,
        "Run `/tts-install` in your server and I’ll walk you through picking my voice and choosing which messages I read aloud.",
        "You’ll get to review everything before I save it.",
        supportLink,
      ].join("\n\n"),
    );
    return true;
  } catch (error) {
    console.error(
      `Failed to send message to owner ${user.id} (${user.tag}) in guild ${guild.id} (${guild.name}):`,
      error,
    );
    return false;
  }
}
