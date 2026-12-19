import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { handleTtsMessage } from "../events/messageCreate/tts.ts";
import { shouldIgnoreMessage } from "../modules/tts/isValidTTS.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("t")
    .setDescription("Read a message aloud in your current voice channel.")
    .addStringOption((option) =>
      option
        .setName("text")
        .setDescription("What Lerche should say.")
        .setRequired(true),
    ),
  async execute(interaction, client, guild) {
    if (!interaction.inCachedGuild() || !interaction.channel) return;
    if (guild.settings.tts.t_prefix_enabled) {
      await interaction.reply({
        content:
          "This server uses plain-text `/t`. Type `/t Hello there!` as a normal message without selecting the command.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const text = interaction.options.getString("text", true);
    if (shouldIgnoreMessage(text)) {
      await interaction.reply({
        content:
          "I skipped that message because it contains `Lignore` or a group mention.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await interaction.deferReply();
    if (!guild.settings.tts.setup_completed_at) {
      await interaction.editReply("Ask an admin to run `/tts-install` first.");
      return;
    }
    if (!guild.settings.tts.room_prefix_enabled) {
      await interaction.editReply(
        "Ask an admin to enable `/t` room mode with `/toggle-tts-mode`.",
      );
      return;
    }
    if (!interaction.member.voice.channel) {
      await interaction.editReply("Join a voice channel before using `/t`.");
      return;
    }
    const connection = client.activeVoiceConnections.get(guild.id);
    if (
      connection &&
      connection.currentChannel.id !== interaction.member.voice.channel.id
    ) {
      await interaction.editReply(
        "Lerche is already speaking in another voice channel. Join that channel or wait for her to disconnect.",
      );
      return;
    }
    await interaction.editReply({
      content: `@${interaction.user.username} said: ${text}`,
    });

    await handleTtsMessage(
      {
        id: interaction.id,
        content: text,
        author: interaction.user,
        member: interaction.member,
        guild: interaction.guild,
        guildId: interaction.guildId,
        channel: interaction.channel,
        channelId: interaction.channelId,
        client: interaction.client,
        mentions: {
          users: client.users.cache.filter((user) =>
            text.includes(`<@${user.id}>`),
          ),
        },
        commandInteraction: interaction,
      },
      client,
    );
  },
};

export default command;
