import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "../types.ts";
import { DBUpsertGuildTTSSettings } from "../../supabase/models/guilds.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("toggle-say-users-name")
    .setDescription("Choose whether Lerche says who wrote each message."),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, client, extendedGuild) {
    await interaction.deferReply();
    const nextValue = !extendedGuild.settings.tts.tts_say_users_name;
    extendedGuild.settings.tts.tts_say_users_name = nextValue;
    await DBUpsertGuildTTSSettings(extendedGuild.settings.tts);

    await interaction.editReply(
      nextValue
        ? "I’ll say who wrote each message before I read it."
        : "I’ll skip the sender’s name and just read the message.",
    );
  },
};

export default command;
