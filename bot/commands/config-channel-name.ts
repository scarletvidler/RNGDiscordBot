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
    .setDescription("Choose the text and voice channels Lerche reads for TTS."),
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
      .setPlaceholder("Choose the channels Lerche should read")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice)
      .setMinValues(1)
      .setMaxValues(25)
      .setDefaultChannels(defaults);
    const message = await interaction.editReply({
      content:
        "Select all channels Lerche should listen to. Keep existing selections to retain them; deselect a channel to remove it. Submitting saves the list and enables channel mode.",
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
          "Channel selection expired. Nothing changed. Run `/config-channel-name` again to try again.",
        components: [],
      });
      return;
    }
    await selection.deferUpdate();
    await interaction.editReply({ components: [] });
    const member = await interaction.guild!.members.fetch(interaction.user.id);
    if (!member.permissions.has("Administrator")) {
      await interaction.editReply(
        "You need Administrator permission to change Lerche's listening channels.",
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
          "One of those channels is no longer available. Nothing changed; run `/config-channel-name` again.",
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
          `Lerche cannot use <#${channel.id}> because she is missing: ${result.missingPermissions.join(", ")}. Nothing changed. Fix its permissions and run \`/config-channel-name\` again.`,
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
      `Lerche will listen in ${selection.values.map((id) => `<#${id}>`).join(", ")}.`,
    );
  },
};

export default command;
