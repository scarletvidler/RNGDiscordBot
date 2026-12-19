import { type ChatInputCommandInteraction } from "discord.js";
import { DBGetGuildSetting } from "../../supabase/models/guilds.ts";
import type { ExtendedClient } from "../types.ts";

export async function canGuildUseLerche(
  interaction: ChatInputCommandInteraction,
): Promise<boolean> {
  const client = interaction.client as ExtendedClient;
  if (
    interaction.guildId &&
    (await isGuildBanned(interaction.guildId, client))
  ) {
    await interaction.reply({
      content:
        "This server is banned from using Lerche. [Contact support](<https://discord.gg/EvRpWuj7We>) if you think this is a mistake.",
    });
    return false;
  }

  if (
    !client.installedGuilds.some((guild) => guild.id === interaction.guildId)
  ) {
    await interaction.reply({
      content:
        "Well, that shouldn't happen. Lerche doesn't think your server exists. Please reinstall her. If this error continues, please reach out on the support server: https://discord.gg/EvRpWuj7We",
    });
    return false;
  }

  return true;
}

// Read on every request so database bans and unbans do not depend on cache expiry.
// Database errors propagate to the caller: access must not bypass a failed check.
export async function isGuildBanned(
  guildId: string,
  client: ExtendedClient,
): Promise<boolean> {
  const isBanned = await DBGetGuildSetting(guildId, "is_banned");
  const guild = client.installedGuilds.find((guild) => guild.id === guildId);
  if (guild) guild.is_banned = isBanned === true;
  if (isBanned !== true) return false;

  await client.activeVoiceConnections.get(guildId)?.destroy({
    destroyConnection: true,
    playDisconnectSound: false,
  });
  return true;
}
