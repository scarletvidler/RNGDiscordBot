import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import {
  DBUpsertGuildTTSSettings,
  syncGuildTTSSettingsWithDB,
} from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("toggle-t-prefix")
    .setDescription(
      "Switch /t between a plain chat prefix and a Discord slash command.",
    ),
  requirements: { userPermissions: ["Administrator"] },
  async execute(interaction, _client, guild) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const settings = await DBUpsertGuildTTSSettings({
      guild_id: guild.id,
      t_prefix_enabled: !guild.settings.tts.t_prefix_enabled,
    });
    syncGuildTTSSettingsWithDB(settings, guild);

    await interaction.editReply(
      settings.t_prefix_enabled
        ? "Type `/t Hello there!` as a normal message in any channel Lerche can read and reply in. Skip Discord’s command suggestion."
        : settings.room_prefix_enabled
          ? "Use Lerche’s `/t` slash command again and put your message in the `text` field."
          : "Plain-text `/t` is off. Lerche will only read your listening channels. Use `/toggle-tts-mode` to switch to the slash command.",
    );
  },
};

export default command;
