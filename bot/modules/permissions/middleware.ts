import {
  Guild,
  GuildChannel,
  GuildChannelResolvable,
  Message,
  VoiceBasedChannel,
  type PermissionResolvable,
} from "discord.js";
import {
  PermissionName,
  type PermissionIdentifier,
} from "./permissionNames.ts";
import { ExtendedClient } from "../../types.ts";

export interface LerchePermissionCheckResult {
  allowed: boolean;
  missingPermissions: string[];
}

export async function getLercheMemberPermissions(
  guild: Guild,
): Promise<PermissionResolvable[] | null> {
  const me =
    guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (!me) return null;
  return me.permissions.toArray();
}

export async function getLercheMemberPermissionsInChannel(
  guild: Guild,
  channel: GuildChannelResolvable,
): Promise<PermissionResolvable[] | null> {
  const me =
    guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (!me) return null;
  const permissionsInChannel = me.permissionsIn(channel);
  return permissionsInChannel.toArray();
}

export async function canLerchePerformAction(
  guild: Guild,
  requiredPermissions: PermissionIdentifier[],
  channel?: GuildChannelResolvable,
): Promise<LerchePermissionCheckResult> {
  const lerchePermissions = channel
    ? await getLercheMemberPermissionsInChannel(guild, channel)
    : await getLercheMemberPermissions(guild);
  if (!lerchePermissions) {
    return {
      allowed: false,
      missingPermissions: requiredPermissions.map((permission) =>
        permission.toString(),
      ),
    };
  }

  const permissions = new Set(
    lerchePermissions.map((permission) => permission.toString()),
  );
  const missingPermissions = requiredPermissions
    .map((permission) => permission.toString())
    .filter((permission) => !permissions.has(permission));

  return {
    allowed: missingPermissions.length === 0,
    missingPermissions,
  };
}

export default async function canSendMessage(
  message: Pick<Message<true>, "guild" | "channel">,
): Promise<{ allowed: boolean; missingPermissions: string[] }> {
  if (!message.guild) return { allowed: false, missingPermissions: [] };

  // Check if Lerche has permissions to send messages in the channel
  const result = await canLerchePerformAction(
    message.guild,
    [
      PermissionName.SendMessages,
      PermissionName.ReadMessageHistory,
      PermissionName.ViewChannel,
      PermissionName.EmbedLinks,
      PermissionName.AttachFiles,
    ],
    message.channel,
  );

  return result;
}

export async function canJoinChannel(
  client: ExtendedClient,
  guild: Guild,
  channel: VoiceBasedChannel,
): Promise<boolean> {
  if (!guild) return false;
  if (!channel || !channel.isVoiceBased()) return false;

  const result = await canLerchePerformAction(
    guild,
    [PermissionName.Connect, PermissionName.Speak, PermissionName.ViewChannel],
    channel,
  );
  return result.allowed;
}
