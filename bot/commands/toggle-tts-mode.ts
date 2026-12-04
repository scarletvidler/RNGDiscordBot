import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { toggleGuildRoomPrefixMode } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("toggle-tts-mode")
    .setDescription(
      "Toggles /t room mode instead of using the configured TTS channels.",
    ),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply();

    const nextValue = await toggleGuildRoomPrefixMode(extendedGuild);

    await interaction.editReply(
      nextValue
        ? "TTS room mode is enabled. Use `/t text:your message` to speak in your current voice channel."
        : extendedGuild.settings.tts.tts_channel_ids === null
          ? `TTS room mode is disabled. Lerche will use #${extendedGuild.settings.tts.tts_channel_name}.`
          : extendedGuild.settings.tts.tts_channel_ids.length
            ? `TTS room mode is disabled. Lerche will listen in ${extendedGuild.settings.tts.tts_channel_ids.map((id) => `<#${id}>`).join(", ")}.`
            : "TTS room mode is disabled. Use `/config-channel-name` to choose the channels Lerche should listen to.",
    );
  },
};

export default command;
