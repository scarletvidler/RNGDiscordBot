import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  type ChatInputCommandInteraction,
  Guild,
  MessageFlags,
  ModalBuilder,
  LabelBuilder,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type TextChannel,
  type VoiceChannel,
} from "discord.js";
import { type ExtendedClient } from "../types.ts";
import {
  VOICE_MODULES,
  isVoiceModuleId,
  type IAM_Voice_Module_Id,
} from "../iam/objects.ts";
import { can, useModule, selectVoice } from "../iam/permissions.ts";
import {
  refreshGuildState,
  invalidateGuildRuntimeState,
} from "./refreshGuildState.ts";
import {
  DEFAULTS,
  getDefaultVoiceId,
  getPresetVoices,
  isPresetVoice,
} from "../config/defaults.ts";
import {
  DBUpsertGuildTTSSettings,
  syncGuildTTSSettingsWithDB,
  type DBGuildWithSettings,
} from "../../supabase/models/guilds.ts";
import ElevenLabs from "./ElevenLabs.ts";
import FishAudio from "./FishAudio.ts";
import { canLerchePerformAction, PermissionName } from "./permissions/index.ts";
import { PRIVACY_NOTICE, PRIVACY_POLICY_URL } from "./privacy.ts";

const activeInstallers = new Set<string>();

const INSTALLER_TIMEOUT = 5 * 60_000;
const REQUIRED_TEXT_PERMISSIONS = [
  PermissionName.ViewChannel,
  PermissionName.SendMessages,
  PermissionName.ReadMessageHistory,
];

class InstallerCancelled extends Error {}

type InstallerMessage = Awaited<
  ReturnType<ChatInputCommandInteraction["fetchReply"]>
>;
type ChannelChoice =
  | { create: true; channels: [] }
  | { create: false; channels: (TextChannel | VoiceChannel)[] }
  | null;

export async function installer(
  _client: ExtendedClient,
  interaction: ChatInputCommandInteraction,
  guild: Guild,
  extendedGuild: DBGuildWithSettings,
): Promise<void> {
  if (activeInstallers.has(guild.id)) {
    await interaction.reply({
      content:
        "Someone is already setting up Lerche in this server. Finish or cancel that setup first.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  activeInstallers.add(guild.id);
  const id = `tts-install:${interaction.id}`;
  try {
    await interaction.reply({
      content:
        "Let’s configure Lerche. Nothing changes until you confirm the final summary.",
      flags: MessageFlags.Ephemeral,
    });
    const message = await interaction.fetchReply();
    const adultOnly = await askYesNo(
      interaction,
      message,
      `${id}:age`,
      "**Before we begin**\nPlease confirm that only people aged **18 or over** will use Lerche in this server. This records your confirmation; it does not verify anyone’s age.",
      "I confirm: 18+ users only",
      "Cancel setup",
    );
    if (!adultOnly)
      throw new InstallerCancelled(
        "Setup cancelled. An 18+ only confirmation is required.",
      );

    await refreshGuildState(extendedGuild);
    const listenRoleId = await askForListenRole(interaction, message, id);
    const roomPrefixEnabled = await askForMode(interaction, message, id);
    const channelChoice = roomPrefixEnabled
      ? null
      : await askForChannels(interaction, message, guild, id);
    const wantsUpdates = await askYesNo(
      interaction,
      message,
      `${id}:updates`,
      "**Can I make a Lerche updates channel?**\nChoose Yes to create `lerche-updates` for Lerche news. An existing updates channel will be reused. Skipping keeps any channel already configured.",
      "Yes, add updates",
      "Skip",
    );
    let updatesChannel = wantsUpdates
      ? await findUpdatesChannel(
          guild,
          extendedGuild.settings.tts.updates_channel_id,
        )
      : null;
    if (wantsUpdates && !updatesChannel) {
      const result = await canLerchePerformAction(guild, [
        PermissionName.ManageChannels,
      ]);
      if (!result.allowed)
        throw new Error(
          "Lerche needs Manage Channels to create lerche-updates. Grant it and rerun setup, or skip the updates channel.",
        );
    }
    const model = await askForModel(interaction, message, id, extendedGuild);
    let requestedVoiceId = getDefaultVoiceId(model);
    if (can(extendedGuild, selectVoice)) {
      requestedVoiceId = await askForVoice(interaction, message, model, id);
    } else {
      requestedVoiceId = await askForPresetVoice(
        interaction,
        message,
        model,
        id,
      );
    }
    const voiceId = isPresetVoice(model, requestedVoiceId)
      ? requestedVoiceId
      : await validateVoice(model, requestedVoiceId);
    const updatesSummary = wantsUpdates
      ? updatesChannel
        ? `<#${updatesChannel.id}>`
        : "Create **lerche-updates**"
      : extendedGuild.settings.tts.updates_channel_id
        ? "Keep the existing updates channel"
        : "Skipped";
    if (
      !(await askForConfirmation(
        interaction,
        message,
        guild,
        listenRoleId,
        roomPrefixEnabled,
        channelChoice,
        model,
        voiceId,
        id,
        updatesSummary,
      ))
    ) {
      throw new InstallerCancelled("Setup cancelled.");
    }
    invalidateGuildRuntimeState(extendedGuild);
    await refreshGuildState(extendedGuild);
    if (
      !can(extendedGuild, useModule(model)) ||
      (!isPresetVoice(model, voiceId) && !can(extendedGuild, selectVoice))
    ) {
      throw new Error(
        "Your server’s package changed during setup. Please run `/tts-install` again to choose an available voice.",
      );
    }

    const createdChannels: TextChannel[] = [];
    const selectedChannels: (TextChannel | VoiceChannel)[] =
      channelChoice?.channels ?? [];
    try {
      if (channelChoice?.create) {
        const selectedChannel = await guild.channels.create({
          name: DEFAULTS.ttsChannelName,
          type: ChannelType.GuildText,
          reason: `Lerche setup confirmed by ${interaction.user.tag}`,
          permissionOverwrites: [
            {
              id: guild.members.me!.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
              ],
            },
          ],
        });
        createdChannels.push(selectedChannel);
        selectedChannels.push(selectedChannel);
      }
      for (const selectedChannel of selectedChannels) {
        const result = await canLerchePerformAction(
          guild,
          REQUIRED_TEXT_PERMISSIONS,
          selectedChannel,
        );
        if (!result.allowed)
          throw new Error(
            `The TTS channel <#${selectedChannel.id}> is missing: ${result.missingPermissions.join(", ")}.`,
          );
      }
      if (wantsUpdates) {
        // Recheck before creation so a channel added during setup is reused.
        updatesChannel = await findUpdatesChannel(
          guild,
          extendedGuild.settings.tts.updates_channel_id,
        );
        if (!updatesChannel) {
          updatesChannel = await guild.channels.create({
            name: "lerche-updates",
            type: ChannelType.GuildText,
            reason: `Lerche updates requested by ${interaction.user.tag}`,
            permissionOverwrites: [
              {
                id: guild.id,
                allow: [
                  PermissionFlagsBits.ViewChannel,
                  PermissionFlagsBits.ReadMessageHistory,
                ],
                deny: [
                  PermissionFlagsBits.SendMessages,
                  PermissionFlagsBits.CreatePublicThreads,
                  PermissionFlagsBits.CreatePrivateThreads,
                  PermissionFlagsBits.SendMessagesInThreads,
                ],
              },
              {
                id: guild.members.me!.id,
                allow: [
                  PermissionFlagsBits.ViewChannel,
                  PermissionFlagsBits.SendMessages,
                  PermissionFlagsBits.ReadMessageHistory,
                  PermissionFlagsBits.EmbedLinks,
                ],
              },
            ],
          });
          createdChannels.push(updatesChannel);
        }
      }
      const settings = await DBUpsertGuildTTSSettings({
        guild_id: guild.id,
        listen_role_id: listenRoleId,
        room_prefix_enabled: roomPrefixEnabled,
        tts_channel_ids: roomPrefixEnabled
          ? extendedGuild.settings.tts.tts_channel_ids
          : selectedChannels.map((channel) => channel.id),
        default_voice_id: voiceId,
        tts_model: model,
        confirmed_18_plus_only: true,
        updates_channel_id: wantsUpdates
          ? updatesChannel!.id
          : extendedGuild.settings.tts.updates_channel_id,
        setup_completed_at: new Date().toISOString(),
      });
      syncGuildTTSSettingsWithDB(settings, extendedGuild);
    } catch (error) {
      for (const channel of createdChannels) {
        await channel
          .delete("Rolling back an incomplete Lerche installation")
          .catch(() =>
            console.error(`Could not remove setup channel ${channel.id}`),
          );
      }
      throw error;
    }
    const channelText = roomPrefixEnabled
      ? "`/t` room mode"
      : selectedChannels.map((channel) => `<#${channel.id}>`).join(", ");
    const readyMessage = `Lerche is ready. **18+ only confirmed.** TTS is available to ${formatRole(guild, listenRoleId)} using ${channelText}, with **${VOICE_MODULES[model].name}**.${wantsUpdates ? ` Updates channel: <#${updatesChannel!.id}>.` : ""}\n\n${PRIVACY_NOTICE}`;
    const channel = interaction.channel;
    if (channel?.isSendable()) {
      await channel.send(readyMessage);
      await interaction.editReply({
        content:
          "Setup is complete. The server announcement is posted in this channel.",
        components: [],
      });
    } else {
      await interaction.editReply({ content: readyMessage, components: [] });
    }
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      error.message.includes("ending with reason: time");
    const messageText =
      error instanceof InstallerCancelled
        ? error.message
        : timedOut
          ? "Setup timed out. Run `/tts-install` to start again."
          : `Setup could not be completed: ${error instanceof Error ? error.message : "Unknown error"}`;
    if (!(error instanceof InstallerCancelled))
      console.error(`Installer failed for guild ${guild.id}:`, error);
    await interaction
      .editReply({ content: messageText, components: [] })
      .catch(() => undefined);
  } finally {
    activeInstallers.delete(guild.id);
  }
}

async function askForPresetVoice(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  model: IAM_Voice_Module_Id,
  id: string,
): Promise<string> {
  const select = new StringSelectMenuBuilder()
    .setCustomId(`${id}:preset-voice`)
    .setPlaceholder("Choose a preset voice")
    .addOptions(
      getPresetVoices(model).map(({ name, id: voiceId }) => ({
        label: name,
        value: voiceId,
        description:
          voiceId === getDefaultVoiceId(model)
            ? "Female default"
            : "Included preset",
      })),
    );
  await interaction.editReply({
    content: `Choose a preset voice for **${VOICE_MODULES[model].name}**.`,
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
    ],
  });
  const choice = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      component.customId === `${id}:preset-voice`,
    time: INSTALLER_TIMEOUT,
  });
  if (!choice.isStringSelectMenu())
    throw new InstallerCancelled("Invalid voice selection; setup cancelled.");
  await choice.deferUpdate();
  return choice.values[0];
}

async function askYesNo(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  id: string,
  content: string,
  yes: string,
  no: string,
): Promise<boolean> {
  await interaction.editReply({
    content,
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${id}:yes`)
          .setLabel(yes)
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${id}:no`)
          .setLabel(no)
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });
  const choice = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      [`${id}:yes`, `${id}:no`].includes(component.customId),
    time: INSTALLER_TIMEOUT,
  });
  if (!choice.isButton())
    throw new InstallerCancelled("Invalid choice; setup cancelled.");
  await choice.deferUpdate();
  return choice.customId === `${id}:yes`;
}

async function findUpdatesChannel(
  guild: Guild,
  configuredId: string | null,
): Promise<TextChannel | null> {
  const channels = await guild.channels.fetch();
  const configured = configuredId ? channels.get(configuredId) : null;
  const channel =
    configured?.type === ChannelType.GuildText &&
    configured.name === "lerche-updates"
      ? configured
      : channels.find(
          (entry) =>
            entry?.type === ChannelType.GuildText &&
            entry.name === "lerche-updates",
        );
  if (!channel || channel.type !== ChannelType.GuildText) return null;
  const result = await canLerchePerformAction(
    guild,
    [...REQUIRED_TEXT_PERMISSIONS, PermissionName.EmbedLinks],
    channel,
  );
  if (!result.allowed)
    throw new Error(
      `Lerche cannot use the existing updates channel because she is missing: ${result.missingPermissions.join(", ")}.`,
    );
  return channel;
}

async function askForListenRole(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  id: string,
): Promise<string | null> {
  const roleMenu = new RoleSelectMenuBuilder()
    .setCustomId(`${id}:role`)
    .setPlaceholder("Choose a role")
    .setMinValues(1)
    .setMaxValues(1);
  const everyoneButton = new ButtonBuilder()
    .setCustomId(`${id}:everyone`)
    .setLabel("Everyone")
    .setStyle(ButtonStyle.Secondary);

  await interaction.editReply({
    content:
      "Who may use Lerche TTS? Choose one role, or choose **Everyone** to allow all server members.",
    components: [
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(roleMenu),
      new ActionRowBuilder<ButtonBuilder>().addComponents(everyoneButton),
    ],
  });
  const selection = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      [`${id}:role`, `${id}:everyone`].includes(component.customId),
    time: INSTALLER_TIMEOUT,
  });
  await selection.deferUpdate();

  if (selection.isButton()) return interaction.guildId;
  if (!selection.isRoleSelectMenu()) {
    throw new InstallerCancelled("Invalid role selection; setup cancelled.");
  }
  const roleId = selection.values[0];
  return roleId;
}

async function askForMode(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  id: string,
): Promise<boolean> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${id}:mode`)
    .setPlaceholder("Choose how messages trigger TTS")
    .addOptions(
      {
        label: "Listening channels",
        value: "channel",
        description:
          "Read messages from selected text and voice channels’ chats.",
      },
      {
        label: "/t room mode",
        value: "prefix",
        description: "Use the /t command to speak in your voice room.",
      },
    );

  await interaction.editReply({
    content:
      "Choose a TTS mode. **Listening channels** read eligible messages automatically from the channels you select. **`/t` room mode** uses the `/t text:...` slash command to speak in the sender’s current voice channel.",
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu),
    ],
  });
  const selection = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      component.customId === `${id}:mode`,
    time: INSTALLER_TIMEOUT,
  });
  if (!selection.isStringSelectMenu()) {
    throw new InstallerCancelled("Invalid mode selection; setup cancelled.");
  }
  await selection.deferUpdate();
  return selection.values[0] === "prefix";
}

async function askForChannels(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  guild: Guild,
  id: string,
): Promise<Exclude<ChannelChoice, null>> {
  const createMenu = new StringSelectMenuBuilder()
    .setCustomId(`${id}:create-channel`)
    .setPlaceholder("Create a channel or select existing channels")
    .addOptions(
      {
        label: "Create Lerche TTS",
        value: "create",
        description: "Allow Lerche to create and configure a new text channel.",
      },
      {
        label: "Use existing channels",
        value: "existing",
        description: "Select one or more text or voice channels.",
      },
    );
  await interaction.editReply({
    content: "May Lerche create a dedicated **Lerche TTS** text channel?",
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(createMenu),
    ],
  });
  const choice = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      component.customId === `${id}:create-channel`,
    time: INSTALLER_TIMEOUT,
  });
  if (!choice.isStringSelectMenu()) {
    throw new InstallerCancelled("Invalid channel choice; setup cancelled.");
  }
  await choice.deferUpdate();

  if (choice.values[0] === "create") {
    const result = await canLerchePerformAction(guild, [
      PermissionName.ManageChannels,
    ]);
    if (!result.allowed) {
      throw new Error(
        `Lerche cannot create a channel because she is missing: ${result.missingPermissions.join(", ")}. Rerun setup after granting it, or choose an existing channel.`,
      );
    }
    return { create: true, channels: [] };
  }

  let channelPrompt =
    "Choose up to 25 text or voice channels whose chats Lerche should read. She must be able to view each channel, send messages, and read message history.";
  while (true) {
    const channelMenu = new ChannelSelectMenuBuilder()
      .setCustomId(`${id}:channel`)
      .setPlaceholder("Choose text or voice channels")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice)
      .setMinValues(1)
      .setMaxValues(25);
    await interaction.editReply({
      content: channelPrompt,
      components: [
        new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
          channelMenu,
        ),
      ],
    });
    const selection = await message.awaitMessageComponent({
      filter: (component) =>
        component.user.id === interaction.user.id &&
        component.customId === `${id}:channel`,
      time: INSTALLER_TIMEOUT,
    });
    if (!selection.isChannelSelectMenu()) {
      throw new InstallerCancelled(
        "Invalid channel selection; setup cancelled.",
      );
    }
    await selection.deferUpdate();

    const channels: (TextChannel | VoiceChannel)[] = [];
    for (const channelId of new Set(selection.values)) {
      const channel = await guild.channels.fetch(channelId);
      if (
        !channel ||
        (channel.type !== ChannelType.GuildText &&
          channel.type !== ChannelType.GuildVoice)
      ) {
        channelPrompt =
          "One of those channels is unavailable. Please select your listening channels again.";
        break;
      }
      const result = await canLerchePerformAction(
        guild,
        REQUIRED_TEXT_PERMISSIONS,
        channel,
      );
      if (!result.allowed) {
        channelPrompt = `Lerche cannot use <#${channel.id}> because she is missing: **${result.missingPermissions.join(", ")}**. Fix its permissions or select your listening channels again.`;
        break;
      }
      channels.push(channel);
    }
    if (channels.length && channels.length === selection.values.length)
      return { create: false, channels };
  }
}

async function askForModel(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  id: string,
  guild: DBGuildWithSettings,
): Promise<IAM_Voice_Module_Id> {
  const models = (Object.keys(VOICE_MODULES) as IAM_Voice_Module_Id[]).filter(
    (model) => VOICE_MODULES[model].integrated && can(guild, useModule(model)),
  );
  if (!models.length)
    throw new Error("No voice models are available for this server’s package.");
  if (models.length === 1) return models[0];
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${id}:model`)
    .setPlaceholder("Choose the default TTS model")
    .addOptions(
      models.map((value) => ({ label: VOICE_MODULES[value].name, value })),
    );
  await interaction.editReply({
    content:
      "Choose the default model. Only models included in your server’s package are shown.",
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu),
    ],
  });
  const selection = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      component.customId === `${id}:model`,
    time: INSTALLER_TIMEOUT,
  });
  if (!selection.isStringSelectMenu()) {
    throw new InstallerCancelled("Invalid model selection; setup cancelled.");
  }
  await selection.deferUpdate();
  const model = selection.values[0];
  if (!isVoiceModuleId(model) || !models.includes(model))
    throw new Error("The selected model is unsupported.");
  return model;
}

async function askForVoice(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  model: IAM_Voice_Module_Id,
  id: string,
): Promise<string> {
  const button = new ButtonBuilder()
    .setCustomId(`${id}:voice-open`)
    .setLabel("Enter a custom voice ID")
    .setStyle(ButtonStyle.Primary);
  await interaction.editReply({
    content: `Use Lerche’s default voice for **${VOICE_MODULES[model].name}**, or enter your own voice ID.`,
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${id}:voice-default`)
          .setLabel("Use Lerche’s default")
          .setStyle(ButtonStyle.Primary),
        button,
      ),
    ],
  });
  const trigger = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      [`${id}:voice-open`, `${id}:voice-default`].includes(component.customId),
    time: INSTALLER_TIMEOUT,
  });
  if (!trigger.isButton()) {
    throw new InstallerCancelled("Invalid voice selection; setup cancelled.");
  }

  if (trigger.customId === `${id}:voice-default`) {
    await trigger.deferUpdate();
    return getDefaultVoiceId(model);
  }
  const input = new TextInputBuilder()
    .setCustomId(`${id}:voice-id`)
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(getDefaultVoiceId(model));
  const modal = new ModalBuilder()
    .setCustomId(`${id}:voice-modal`)
    .setTitle("Choose the default voice")
    .addLabelComponents(
      new LabelBuilder()
        .setLabel("Voice ID")
        .setDescription("Paste a voice ID from the selected provider.")
        .setTextInputComponent(input),
    );
  await trigger.showModal(modal);

  const submission = await trigger.awaitModalSubmit({
    filter: (modalInteraction) =>
      modalInteraction.user.id === interaction.user.id &&
      modalInteraction.customId === `${id}:voice-modal`,
    time: INSTALLER_TIMEOUT,
  });
  await submission.deferUpdate();
  return submission.fields.getTextInputValue(`${id}:voice-id`).trim();
}

async function validateVoice(
  model: IAM_Voice_Module_Id,
  requestedVoiceId: string,
): Promise<string> {
  if (!requestedVoiceId) throw new Error("A default voice ID is required.");
  try {
    if (VOICE_MODULES[model].provider === "fish") {
      return await FishAudio.getInstance().ensureVoiceAvailable(
        requestedVoiceId,
      );
    }
    return await ElevenLabs.getInstance().ensureVoiceAvailable(
      requestedVoiceId,
    );
  } catch (error) {
    console.error("Default voice validation failed:", error);
    throw new Error(
      `The voice ID ${requestedVoiceId} is not accessible for ${VOICE_MODULES[model].name}.`,
    );
  }
}

async function askForConfirmation(
  interaction: ChatInputCommandInteraction,
  message: InstallerMessage,
  guild: Guild,
  roleId: string | null,
  roomPrefixEnabled: boolean,
  channelChoice: ChannelChoice,
  model: IAM_Voice_Module_Id,
  voiceId: string,
  id: string,
  updatesSummary: string,
): Promise<boolean> {
  const mode = roomPrefixEnabled
    ? "`/t` room mode"
    : channelChoice?.create
      ? "Create a new **Lerche TTS** channel"
      : channelChoice?.channels.map((channel) => `<#${channel.id}>`).join(", ");
  const confirm = new ButtonBuilder()
    .setCustomId(`${id}:confirm`)
    .setLabel("Confirm setup")
    .setStyle(ButtonStyle.Success);
  const cancel = new ButtonBuilder()
    .setCustomId(`${id}:cancel`)
    .setLabel("Cancel")
    .setStyle(ButtonStyle.Secondary);
  await interaction.editReply({
    content: [
      "**Confirm Lerche setup**",
      "Age restriction: **18+ users only confirmed**",
      `Updates channel: ${updatesSummary}`,
      `Allowed users: ${formatRole(guild, roleId)}`,
      `Mode/channels: ${mode}`,
      `Default model: **${VOICE_MODULES[model].name}**`,
      `Default voice ID: \`${voiceId}\``,
      PRIVACY_NOTICE,
      `Privacy policy: ${PRIVACY_POLICY_URL}`,
    ].join("\n"),
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(confirm, cancel),
    ],
  });
  const selection = await message.awaitMessageComponent({
    filter: (component) =>
      component.user.id === interaction.user.id &&
      (component.customId === `${id}:confirm` ||
        component.customId === `${id}:cancel`),
    time: INSTALLER_TIMEOUT,
  });
  if (!selection.isButton()) return false;
  await selection.deferUpdate();
  return selection.customId === `${id}:confirm`;
}

function formatRole(guild: Guild, roleId: string | null): string {
  if (roleId === guild.id) return "Everyone";
  return roleId && guild.roles.cache.has(roleId)
    ? `<@&${roleId}>`
    : "the legacy Lerche Listens role";
}
