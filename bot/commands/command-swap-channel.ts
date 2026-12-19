import { ChatInputCommandInteraction, SlashCommandBuilder } from "discord.js";
import ClientInstance from "../modules/ClientInstance.ts";
import invariant from "tiny-invariant";
import { BotCommand } from "../types.ts";
import { canJoinChannel } from "../modules/permissions/middleware.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("command-swap-channel")
    .setDescription("Move Lerche to your voice channel."),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      if (!interaction.inCachedGuild()) {
        await interaction.reply("Use this command in a server.");
        return;
      }
      const voiceChannel = interaction.member.voice.channel;

      if (!voiceChannel) {
        await interaction.reply(
          "Join the voice channel you want me to move to, then try again.",
        );
        return;
      }

      invariant(interaction.guildId, "Command must be used in a server.");

      const voiceInstance = ClientInstance.activeVoiceConnections.get(
        interaction.guildId,
      );

      if (!voiceInstance) {
        await interaction.reply(
          "I’m not in voice chat yet. Send a TTS message and I’ll join you.",
        );
        return;
      }

      const allowedResults = await canJoinChannel(
        ClientInstance,
        interaction.guild,
        voiceChannel,
      );

      if (!allowedResults) {
        await interaction.reply(
          `I need **View Channel**, **Connect** and **Speak** in **${voiceChannel.name}**. Check my permissions and try again.`,
        );
        return;
      }

      await voiceInstance.destroy({
        destroyConnection: true,
        playDisconnectSound: false,
      });
      voiceInstance.currentChannel = voiceChannel;
      voiceInstance.setVoiceConnection();

      await interaction.reply(`I’ve moved to **${voiceChannel.name}**.`);
    } catch (error) {
      console.error("Error executing swap-channel command:", error);
      if (error instanceof Error) {
        await interaction.reply(
          error.message || "An error occurred while trying to swap channels.",
        );
      } else {
        await interaction.reply(
          "I couldn’t switch voice channels. Please try again.",
        );
      }
    }
  },
};

export default command;
