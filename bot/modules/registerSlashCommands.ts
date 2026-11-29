import { Routes } from "discord.js";
import type { ExtendedClient } from "../types.ts";
import { apiConnect } from "../api/apiConnect.ts";

export async function registerSlashCommands(
  client: ExtendedClient,
  guildIds: string[],
  token: string,
): Promise<void> {
  try {
    const rest = apiConnect(token);
    for (const guildId of guildIds) {
      const commandsJson = client.commands
        .filter((cmd) => !cmd.guildId || cmd.guildId === guildId)
        .map((cmd) => cmd.data.toJSON());
      console.log(`Adding commands for guild 📢 ${guildId}...`);
      const data = (await rest.put(
        Routes.applicationGuildCommands(client.application!.id, guildId),
        { body: commandsJson },
      )) as unknown[];
      console.log(
        `✅ Successfully registered ${data.length} commands for guild 🏘️ ${guildId}.`,
      );
    }
  } catch (error) {
    console.error("❌ Error registering slash commands:", error);
  }
}
