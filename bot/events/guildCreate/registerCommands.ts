import type { ExtendedClient } from "../../types.ts";
import { registerSlashCommands } from "../../modules/registerSlashCommands.ts";

export async function registerGuildCommands(
  client: ExtendedClient,
  guildId: string,
): Promise<void> {
  await registerSlashCommands(client, [guildId], process.env.BOT_TOKEN!);
}
