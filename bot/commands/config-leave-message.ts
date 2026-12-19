import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import type { BotCommand } from "../types.ts";
import { DBUpsertGuildTTSSettings } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("config-leave-message")
    .setDescription(
      "Choose whether Lerche says goodbye before leaving voice chat.",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addBooleanOption((option) =>
      option
        .setName("enabled")
        .setDescription(
          "Turn on the goodbye message or turn it off to leave quietly.",
        )
        .setRequired(true),
    ),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const enabled = interaction.options.getBoolean("enabled", true);
    await DBUpsertGuildTTSSettings({
      guild_id: extendedGuild.id,
      leave_message_enabled: enabled,
    });
    // Update cached settings only after the save succeeds.
    extendedGuild.settings.tts.leave_message_enabled = enabled;
    const activeVoice = client.activeVoiceConnections.get(extendedGuild.id);
    if (activeVoice) {
      activeVoice.DBGuild.settings.tts.leave_message_enabled = enabled;
    }
    await interaction.editReply(
      enabled
        ? "I’ll say goodbye before leaving voice chat."
        : "I’ll leave voice chat quietly.",
    );
  },
};

export default command;
