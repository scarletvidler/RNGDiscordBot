import {
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  ComponentType,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { BotCommand } from "../types.ts";
import {
  DBUpsertGuildTTSSettings,
  syncGuildTTSSettingsWithDB,
} from "../../supabase/models/guilds.ts";
import {
  canLerchePerformAction,
  PermissionName,
} from "../modules/permissions/index.ts";

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("config-channel-name")
    .setDescription("Choose which text and voice chats Lerche reads aloud."),
  requirements: {
    userPermissions: ["Administrator"],
  },
  async execute(interaction, _client, extendedGuild) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channels = await interaction.guild!.channels.fetch();
    const selectedIds = extendedGuild.settings.tts.tts_channel_ids;
    const defaults = channels
      .filter(
        (channel) =>
          channel !== null &&
          (channel.type === ChannelType.GuildText ||
            channel.type === ChannelType.GuildVoice) &&
          (selectedIds
            ? selectedIds.includes(channel.id)
            : channel.name === extendedGuild.settings.tts.tts_channel_name),
      )
      .map((channel) => channel!.id)
      .slice(0, 25);
    const menu = new ChannelSelectMenuBuilder()
      .setCustomId(`tts-channels:${interaction.id}`)
      .setPlaceholder("Choose listening channels")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice)
      .setMinValues(1)
      .setMaxValues(25)
      .setDefaultChannels(defaults);
    const message = await interaction.editReply({
      content:
        "**Where should I listen?**\nSelect up to **25** channels, including any you want to keep. Submitting replaces the list and turns on automatic reading.",
      components: [
        new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(menu),
      ],
    });
    let selection;
    try {
      selection = await message.awaitMessageComponent({
        componentType: ComponentType.ChannelSelect,
        filter: (component) =>
          component.user.id === interaction.user.id &&
          component.customId === menu.data.custom_id,
        time: 5 * 60_000,
      });
    } catch {
      await interaction.editReply({
        content:
          "Time’s up. I kept your channels as they were. Run `/config-channel-name` to try again.",
        components: [],
      });
      return;
    }
    await selection.deferUpdate();
    await interaction.editReply({ components: [] });
    const member = await interaction.guild!.members.fetch(interaction.user.id);
    if (!member.permissions.has("Administrator")) {
      await interaction.editReply(
        "You need **Administrator** permission to change where I listen.",
      );
      return;
    }
    for (const id of selection.values) {
      const channel = await interaction.guild!.channels.fetch(id);
      if (
        !channel ||
        (channel.type !== ChannelType.GuildText &&
          channel.type !== ChannelType.GuildVoice)
      ) {
        await interaction.editReply(
          "One channel is unavailable, so I kept your old list. Run `/config-channel-name` to choose again.",
        );
        return;
      }
      const result = await canLerchePerformAction(
        interaction.guild!,
        [
          PermissionName.ViewChannel,
          PermissionName.SendMessages,
          PermissionName.ReadMessageHistory,
        ],
        channel,
      );
      if (!result.allowed) {
        await interaction.editReply(
          `I need **${result.missingPermissions.join(", ")}** in <#${channel.id}>. Your list hasn’t changed. Give me access, then run \`/config-channel-name\` again.`,
        );
        return;
      }
    }

    const settings = await DBUpsertGuildTTSSettings({
      guild_id: extendedGuild.id,
      tts_channel_ids: selection.values,
      room_prefix_enabled: false,
    });
    syncGuildTTSSettingsWithDB(settings, extendedGuild);
    await interaction.editReply(
      `I’ll now read messages automatically in ${selection.values.map((id) => `<#${id}>`).join(", ")}.`,
    );
  },
};

export default command;
