import { type Interaction } from "discord.js";
import type { BotEvent, ExtendedClient } from "../../types.ts";
import { getGuildChatInputInteraction } from "./guards.ts";
import { ensureCommandPermissions } from "./permissions.ts";
import { executeCommandSafely } from "./executeCommand.ts";

const event: BotEvent<[Interaction, ExtendedClient]> = {
  type: "interactionCreate",
  execute: async (interaction, client) => {
    if (interaction.isAutocomplete()) {
      try {
        const command = client.commands.get(interaction.commandName);
        const guild = client.installedGuilds.find(
          (g) => g.id === interaction.guildId,
        );
        if (!guild || guild.is_banned || !command?.autocomplete) {
          await interaction.respond([]);
          return;
        }
        await command.autocomplete(interaction, guild);
      } catch (error) {
        console.error("Error loading command choices:", error);
      }
      return;
    }

    const guildInteraction = await getGuildChatInputInteraction(interaction);
    if (!guildInteraction) return;

    const command = guildInteraction.client.commands.get(
      guildInteraction.commandName,
    );
    if (!command) {
      console.error(
        `No command matching ${guildInteraction.commandName} was found.`,
      );
      return;
    }

    if (!(await ensureCommandPermissions(guildInteraction, command))) return;

    await executeCommandSafely(guildInteraction, command, client);
  },
};

export default event;
