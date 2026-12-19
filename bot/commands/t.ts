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
        .setDescription("What would you like me to say?")
        .setRequired(true),
    ),
  async execute(interaction, client, guild) {
    if (!interaction.inCachedGuild() || !interaction.channel) return;
    if (guild.settings.tts.t_prefix_enabled) {
      await interaction.reply({
        content:
          "Type `/t Hello there!` directly in chat here. Skip Discord’s slash command suggestion.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const text = interaction.options.getString("text", true);
    if (shouldIgnoreMessage(text)) {
      await interaction.reply({
        content:
          "I skipped that message. I don’t read messages containing `Lignore`, `@here` or `@everyone`.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await interaction.deferReply();
    if (!guild.settings.tts.setup_completed_at) {
      await interaction.editReply(
        "I’m not set up yet. Ask an admin to run `/tts-install`.",
      );
      return;
    }
    if (!guild.settings.tts.room_prefix_enabled) {
      await interaction.editReply(
        "I’m listening in selected channels. To use `/t`, ask an admin to switch modes with `/toggle-tts-mode`.",
      );
      return;
    }
    if (!interaction.member.voice.channel) {
      await interaction.editReply("Join a voice channel, then try `/t` again.");
      return;
    }
    const connection = client.activeVoiceConnections.get(guild.id);
    if (
      connection &&
      connection.currentChannel.id !== interaction.member.voice.channel.id
    ) {
      await interaction.editReply(
        "I’m in another voice channel. Join me there or wait until I disconnect.",
      );
      return;
    }
    await interaction.editReply({
      content: `**@${interaction.user.username}** · ${text}`,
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
