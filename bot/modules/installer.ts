import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  type ChatInputCommandInteraction,
  Guild,
  MessageFlags,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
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
import { canLerchePerformAction, PermissionName } from "./permissions/index.ts";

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
        "Setup is already open on this server. Try again once it’s finished or cancelled.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  activeInstallers.add(guild.id);
  const id = `tts-install:${interaction.id}`;
  try {
    await interaction.reply({
      content: "Let’s get set up! I’ll show you everything before you save.",
      flags: MessageFlags.Ephemeral,
    });
    const message = await interaction.fetchReply();
    const adultOnly = await askYesNo(
      interaction,
      message,
      `${id}:age`,
      "**Before we start**\nPlease confirm that everyone who’ll use Lerche here is **18 or older**. I’ll save your confirmation. I can’t verify anyone’s age.",
      "I confirm everyone using Lerche is 18+",
      "Cancel setup",
    );
    if (!adultOnly)
      throw new InstallerCancelled(
        "I’ve cancelled setup. To continue, you’ll need to confirm that only people **18 or older** will use Lerche.",
      );

    await refreshGuildState(extendedGuild);
    const listenRoleId = await askForListenRole(interaction, message, id);
    const roomPrefixEnabled = await askForMode(interaction, message, id);
    const channelChoice = roomPrefixEnabled
      ? null
      : await askForChannels(interaction, message, guild, id);
    const model = await askForModel(interaction, message, id, extendedGuild);
    const { tts_model: savedModel, default_voice_id: savedVoice } =
      extendedGuild.settings.tts;
    const sameProvider =
      isVoiceModuleId(savedModel) &&
      VOICE_MODULES[savedModel].provider === VOICE_MODULES[model].provider;
    const voiceId =
      sameProvider &&
      savedVoice &&
      (isPresetVoice(model, savedVoice) || can(extendedGuild, selectVoice))
        ? savedVoice
        : getDefaultVoiceId(model);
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
      ))
    ) {
      throw new InstallerCancelled("I’ve cancelled setup. Nothing changed.");
    }
    invalidateGuildRuntimeState(extendedGuild);
    await refreshGuildState(extendedGuild);
    if (
      !can(extendedGuild, useModule(model)) ||
      (!isPresetVoice(model, voiceId) && !can(extendedGuild, selectVoice))
    ) {
      throw new InstallerCancelled(
        "Your plan changed during setup. Run `/tts-install` again to pick an available model.",
      );
    }

    let createdChannel: TextChannel | undefined;
    const selectedChannels: (TextChannel | VoiceChannel)[] =
      channelChoice?.channels ?? [];
    try {
      if (channelChoice?.create) {
        createdChannel = await guild.channels.create({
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
        selectedChannels.push(createdChannel);
      }
      for (const selectedChannel of selectedChannels) {
        const result = await canLerchePerformAction(
          guild,
          REQUIRED_TEXT_PERMISSIONS,
          selectedChannel,
        );
        if (!result.allowed)
          throw new InstallerCancelled(
            `I couldn’t finish setup. Give me **${result.missingPermissions.join(", ")}** in <#${selectedChannel.id}>, then run \`/tts-install\` again.`,
          );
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
        setup_completed_at: new Date().toISOString(),
      });
      syncGuildTTSSettingsWithDB(settings, extendedGuild);
    } catch (error) {
      if (createdChannel) {
        try {
          await createdChannel.delete(
            "Rolling back an incomplete Lerche installation",
          );
        } catch {
          console.error(`Could not remove setup channel ${createdChannel.id}`);
        }
      }
      throw error;
    }
    const channelText = roomPrefixEnabled
      ? "`/t` room mode"
      : selectedChannels.map((channel) => `<#${channel.id}>`).join(", ");
    const channel = interaction.channel;
    const announce = channel?.isSendable();
    const readyMessage = [
      announce ? "**I’m ready!** 🎙️" : "**Setup saved** · 18+ only confirmed",
      `• **Who can use TTS** · ${formatRole(guild, listenRoleId)}${announce ? " (18+ only confirmed)" : ""}`,
      `• **Where I’ll listen** · ${channelText}`,
      `• **Voice model** · ${VOICE_MODULES[model].name}`,
    ].join("\n");
    if (announce) {
      await channel.send(readyMessage);
      await interaction.editReply({
        content: "All set! I’ve posted the details in this channel.",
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
          ? "Setup timed out. Run `/tts-install` when you’re ready to start over."
          : "Something went wrong during setup. Check your settings before trying `/tts-install` again.";
    if (!(error instanceof InstallerCancelled))
      console.error(`Installer failed for guild ${guild.id}:`, error);
    await interaction
      .editReply({ content: messageText, components: [] })
      .catch(() => undefined);
  } finally {
    activeInstallers.delete(guild.id);
  }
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
    throw new InstallerCancelled(
      "I couldn’t read your choice. Setup stopped. Run `/tts-install` to try again.",
    );
  await choice.deferUpdate();
  return choice.customId === `${id}:yes`;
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
      "**Who can use text-to-speech?**\nPick one role or choose **Everyone** to include the whole server.",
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
    throw new InstallerCancelled(
      "I couldn’t read that role. Run `/tts-install` to choose again.",
    );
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
    .setPlaceholder("Choose a mode")
    .addOptions(
      {
        label: "Listening channels",
        value: "channel",
        description: "Read selected text and voice chats automatically.",
      },
      {
        label: "/t room mode",
        value: "prefix",
        description: "Read only /t messages in your voice channel.",
      },
    );

  await interaction.editReply({
    content:
      "**What should I read aloud?**\n• **Listening channels** — messages in the chats you pick.\n• **Room mode** — only messages sent with `/t`.\nBy default, `/t` is a slash command. Use `/toggle-t-prefix` to allow plain `/t hello` messages in either mode.",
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
    throw new InstallerCancelled(
      "I couldn’t read that mode. Run `/tts-install` to choose again.",
    );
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
    .setPlaceholder("Choose where I’ll listen")
    .addOptions(
      {
        label: "Create Lerche TTS",
        value: "create",
        description: "I’ll set up a new text channel.",
      },
      {
        label: "Use existing channels",
        value: "existing",
        description: "Pick one or more text or voice channels.",
      },
    );
  await interaction.editReply({
    content:
      "Should I create a **Lerche TTS** text channel or use channels you already have?",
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
    throw new InstallerCancelled(
      "I couldn’t read that channel choice. Run `/tts-install` to try again.",
    );
  }
  await choice.deferUpdate();

  if (choice.values[0] === "create") {
    const result = await canLerchePerformAction(guild, [
      PermissionName.ManageChannels,
    ]);
    if (!result.allowed) {
      throw new InstallerCancelled(
        `I need **${result.missingPermissions.join(", ")}** to create a channel. Run \`/tts-install\` again after granting access, or pick an existing channel.`,
      );
    }
    return { create: true, channels: [] };
  }

  const channelPrompt =
    "Pick up to **25** text or voice chats, then press **Confirm channels**.";
  let selectedIds: string[] = [];
  let problem = "";
  while (true) {
    const channelMenu = new ChannelSelectMenuBuilder()
      .setCustomId(`${id}:channel`)
      .setPlaceholder("Choose text or voice channels")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice)
      .setMinValues(0)
      .setMaxValues(25)
      .setDefaultChannels(selectedIds);
    const confirm = new ButtonBuilder()
      .setCustomId(`${id}:confirm-channels`)
      .setLabel("Confirm channels")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(selectedIds.length === 0);
    await interaction.editReply({
      content: problem || channelPrompt,
      components: [
        new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
          channelMenu,
        ),
        new ActionRowBuilder<ButtonBuilder>().addComponents(confirm),
      ],
    });
    const selection = await message.awaitMessageComponent({
      filter: (component) =>
        component.user.id === interaction.user.id &&
        (component.customId === `${id}:channel` ||
          component.customId === `${id}:confirm-channels`),
      time: INSTALLER_TIMEOUT,
    });
    await selection.deferUpdate();
    if (selection.isChannelSelectMenu()) {
      selectedIds = [...new Set(selection.values)];
      problem = "";
      continue;
    }
    if (!selection.isButton() || !selectedIds.length) continue;

    // Fetch fresh overrides so an admin can fix access and confirm again.
    if (problem) await guild.members.fetchMe({ force: true });
    const available = await guild.channels.fetch();
    const channels: (TextChannel | VoiceChannel)[] = [];
    for (const channelId of selectedIds) {
      const channel = available.get(channelId);
      if (
        !channel ||
        (channel.type !== ChannelType.GuildText &&
          channel.type !== ChannelType.GuildVoice)
      ) {
        problem = `I can’t see <#${channelId}>. Check my permissions or pick another channel, then press **Confirm channels** again.`;
        break;
      }
      const result = await canLerchePerformAction(
        guild,
        REQUIRED_TEXT_PERMISSIONS,
        channel,
      );
      if (!result.allowed) {
        const missing = result.missingPermissions.map((name) =>
          name.replace(/([a-z])([A-Z])/g, "$1 $2"),
        );
        problem = `I need **${missing.join(", ")}** in <#${channel.id}>. Give me access or remove that channel, then press **Confirm channels** again.`;
        break;
      }
      channels.push(channel);
    }
    if (channels.length === selectedIds.length)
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
    throw new InstallerCancelled(
      "I couldn’t find a voice model for your plan. Please contact support.",
    );
  if (models.length === 1) return models[0];
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${id}:model`)
    .setPlaceholder("Choose a voice model")
    .addOptions(
      models.map((value) => ({
        label: VOICE_MODULES[value].name,
        value,
        description:
          value === DEFAULTS.defaultModel
            ? "Default for new servers"
            : undefined,
      })),
    );
  await interaction.editReply({
    content:
      "**Which voice model should I use by default?**\nThese models come with your server’s plan.",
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
    throw new InstallerCancelled(
      "I couldn’t read that model choice. Run `/tts-install` to try again.",
    );
  }
  await selection.deferUpdate();
  const model = selection.values[0];
  if (!isVoiceModuleId(model) || !models.includes(model))
    throw new InstallerCancelled(
      "I can’t use that model. Run `/tts-install` again and pick one from the list.",
    );
  return model;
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
): Promise<boolean> {
  const mode = roomPrefixEnabled
    ? "`/t` room mode"
    : channelChoice?.create
      ? "Create a new **Lerche TTS** channel"
      : channelChoice?.channels.map((channel) => `<#${channel.id}>`).join(", ");
  const preset = getPresetVoices(model).find((voice) => voice.id === voiceId);
  const voiceName = preset?.name ?? "Your saved voice";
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
      "**Ready to save?**",
      "• **18+ only** confirmed",
      `• **Who can use TTS** · ${formatRole(guild, roleId)}`,
      `• **Where I’ll listen** · ${mode}`,
      `• **Default model** · ${VOICE_MODULES[model].name}`,
      `• **Voice** · ${voiceName}`,
      "Change my voice anytime with `/config-default-voice`.",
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
