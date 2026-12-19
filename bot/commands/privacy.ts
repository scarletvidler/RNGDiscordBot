import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { PRIVACY_POLICY_URL, PRIVACY_SUPPORT_URL } from "../modules/privacy.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("privacy")
    .setDescription("Find out what I save and how to get it deleted."),
  async execute(interaction) {
    await interaction.reply({
      content: [
        "**What happens when I read your messages?**",
        "When you’re in voice, I can read aloud what you type in your server’s TTS channels. In room mode, I only read what you send with `/t`.",
        "I send the text to ElevenLabs or Fish Audio to turn it into speech. Everyone in your voice channel can hear it. I don’t record your mic.",
        "**What do I save?**",
        "I save your Discord user ID, what you typed and what I said out loud. After 30 days, I clear all three. I keep details like the time, server, channel and message ID so I can count how often I’m used.",
        `Want to see, change or delete your data? [Contact our support team](${PRIVACY_SUPPORT_URL}) and ask to chat privately. Please keep personal details out of public channels.`,
        `[Read the full privacy policy](${PRIVACY_POLICY_URL})`,
      ].join("\n\n"),
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  },
};

export default command;
