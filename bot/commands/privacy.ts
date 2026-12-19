import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { PRIVACY_POLICY_URL, PRIVACY_SUPPORT_URL } from "../modules/privacy.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("privacy")
    .setDescription("Read Lerche's privacy policy and request data deletion."),
  async execute(interaction) {
    await interaction.reply({
      content: [
        "**Lerche and your data**",
        "In listening-channel mode, eligible messages are read aloud. In room mode, only text submitted with `/t` is read. Selected text goes to ElevenLabs or Fish Audio for speech generation, and audio is played to people in the voice channel.",
        "Lerche logs your user ID, original text and spoken text. After 30 days, she clears those fields and keeps the time, server, channel and message IDs and speech mode for usage counts. She keeps server settings, voice assignments, usage and purchase records needed to operate the service. Older profile/game records may also remain until deletion is requested.",
        `Full policy: ${PRIVACY_POLICY_URL}`,
        `To request access, correction or deletion, contact the maintainers privately through the support server: ${PRIVACY_SUPPORT_URL}. Ask for a private conversation; do not post message text or personal information publicly. We will verify you control the account or server concerned. This command does not delete data itself.`,
      ].join("\n\n"),
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  },
};

export default command;
