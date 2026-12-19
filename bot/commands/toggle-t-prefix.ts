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
      "Switch between typing /t in chat and using the /t slash command.",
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
        ? "**Plain-text `/t` is on.** Type `/t Hello there!` anywhere I can read and reply. Skip Discord’s command suggestion."
        : settings.room_prefix_enabled
          ? "**Plain-text `/t` is off.** Choose the `/t` slash command and enter your message in `text`."
          : "**Plain-text `/t` is off.** I’ll only read messages in your listening channels. Use `/toggle-tts-mode` to switch to the slash command.",
    );
  },
};

export default command;
