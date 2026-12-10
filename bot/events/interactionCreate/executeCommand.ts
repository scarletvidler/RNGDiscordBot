import { MessageFlags, type ChatInputCommandInteraction } from "discord.js";
import type { ExtendedClient, BotCommand } from "../../types.ts";
import { canGuildUseLerche } from "../../modules/canGuildUseLerche.ts";

export async function executeCommandSafely(
  interaction: ChatInputCommandInteraction,
  command: BotCommand,
  client: ExtendedClient,
): Promise<void> {
  try {
    // Privacy information must remain available even when service access is blocked.
    if (
      interaction.commandName !== "privacy" &&
      !(await canGuildUseLerche(interaction))
    )
      return;
    const guild = client.installedGuilds.find(
      (g) => g.id === interaction.guildId,
    )!;

    await command.execute(interaction, client, guild);
  } catch (error) {
    console.error(error);
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({
        content: "There was an error while executing this command!",
        flags: MessageFlags.Ephemeral,
      });
    } else {
      await interaction.reply({
        content: "There was an error while executing this command!",
        flags: MessageFlags.Ephemeral,
      });
    }
  }
}
