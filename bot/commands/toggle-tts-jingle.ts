import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { DBUpsertGuildTTSSettings } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("toggle-tts-jingle")
    .setDescription("Turn the jingle before the first message on or off."),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply();
    const nextValue = !extendedGuild.settings.tts.tts_ping_sound_enabled;
    extendedGuild.settings.tts.tts_ping_sound_enabled = nextValue;
    await DBUpsertGuildTTSSettings(extendedGuild.settings.tts);

    await interaction.editReply(
      nextValue
        ? "I’ll play a short jingle before the first message after a pause."
        : "I’ll skip the jingle before reading messages.",
    );
  },
};

export default command;
