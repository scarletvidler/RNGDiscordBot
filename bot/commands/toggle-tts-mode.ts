import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { toggleGuildRoomPrefixMode } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("toggle-tts-mode")
    .setDescription(
      "Switch between automatic reading in selected channels and /t only.",
    ),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply();

    const nextValue = await toggleGuildRoomPrefixMode(extendedGuild);
    const settings = extendedGuild.settings.tts;
    if (nextValue) {
      await interaction.editReply(
        settings.t_prefix_enabled
          ? "Room mode is on. I’ll only read messages that start with `/t `, like `/t Hello there!`."
          : "Room mode is on. Use the `/t` slash command to speak in your current voice channel.",
      );
      return;
    }

    const channels =
      settings.tts_channel_ids === null
        ? `#${settings.tts_channel_name}`
        : settings.tts_channel_ids.map((id) => `<#${id}>`).join(", ");
    const listening = channels
      ? `I’ll read messages automatically in ${channels}.`
      : "Use `/config-channel-name` to choose my listening channels.";
    await interaction.editReply(
      settings.t_prefix_enabled
        ? `${listening} In other channels, you can still type \`/t Hello there!\` directly in chat.`
        : listening,
    );
  },
};

export default command;
