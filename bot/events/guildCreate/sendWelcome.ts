import { fileURLToPath } from "node:url";
import { escapeMarkdown, type Guild, type User } from "discord.js";
import {
  getLercheMemberPermissionsInChannel,
  PermissionName,
} from "../../modules/permissions/index.ts";

const welcomeClip = fileURLToPath(
  new URL("../../assets/sounds/Hi-Im-Lerche.mp3", import.meta.url),
);
const supportLink =
  "Need a hand? [Join my support server](<https://discord.gg/NZWJvdsMKn>)";

export async function sendWelcomeMessage(guild: Guild): Promise<void> {
  const channel = guild.systemChannel;
  if (!channel) return;
  try {
    const permissions = await getLercheMemberPermissionsInChannel(
      guild,
      channel,
    );
    if (
      !permissions?.includes(PermissionName.ViewChannel) ||
      !permissions.includes(PermissionName.SendMessages)
    ) {
      console.warn(
        `Lerche does not have permission to send messages in the system channel of guild "${guild.name}". Skipping system channel welcome message.`,
      );
      return;
    }

    const content = [
      "**Hey everyone, I’m Lerche!** 👋",
      "Feel like typing instead of talking? I can read your messages out loud in voice chat.",
      "An admin can run `/tts-install` to get me set up.",
      supportLink,
    ].join("\n\n");
    if (!permissions.includes(PermissionName.AttachFiles)) {
      await channel.send(content);
      return;
    }
    await channel.send({
      content: `${content}\n\n🎧 Here’s a little demo of what I sound like.`,
      files: [welcomeClip],
    });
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
