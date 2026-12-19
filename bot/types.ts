import { Client, Collection, Guild } from "discord.js";
import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  SlashCommandOptionsOnlyBuilder,
  VoiceBasedChannel,
  Message,
} from "discord.js";
import type { DBGuildWithSettings } from "../supabase/models/guilds.ts";
import type VoiceInstance from "./modules/voice/VoiceInstance.ts";
import VoicePlayer from "./modules/voice/VoicePlayer.ts";
import { DBVoiceRole, DBVoiceUser } from "../supabase/models/voice.ts";

export type channelWithPlayer = VoiceBasedChannel & {
  player?: VoicePlayer;
};

export type TTSInput = Pick<
  Message<true>,
  | "id"
  | "content"
  | "author"
  | "member"
  | "guild"
  | "guildId"
  | "channel"
  | "channelId"
  | "client"
> & {
  mentions: Pick<Message["mentions"], "users">;
  commandInteraction?: ChatInputCommandInteraction<"cached">;
  prefixed?: boolean;
  pinned?: boolean;
  attachments?: Message["attachments"];
  embeds?: Message["embeds"];
  reply?: Message<true>["reply"];
};
export interface BotCommand {
  autocomplete?(
    interaction: AutocompleteInteraction,
    guild: DBGuildWithSettings,
  ): Promise<void>;
  guildId?: string;
  data: SlashCommandOptionsOnlyBuilder;
  requirements?: {
    userPermissions?: string[];
  };
  execute(
    interaction: ChatInputCommandInteraction,
    client: ExtendedClient,
    guild: DBGuildWithSettings,
  ): Promise<void>;
}

export interface BotEvent<TArgs extends unknown[] = unknown[]> {
  type: string;
  execute(...args: TArgs): Promise<void> | void;
}

export type APIGuild = {
  id: string;
  name: string;
};

export class ExtendedClient extends Client {
  ownerId!: string;
  prefix!: string;
  commands: Collection<string, BotCommand>;
  installedGuilds!: DBGuildWithSettings[];
  activeVoiceConnections: Map<Guild["id"], VoiceInstance> = new Map();
  constructor(options: any) {
    super(options);
    this.commands = new Collection();
    this.activeVoiceConnections = new Map();
  }
}

declare module "discord.js" {
  interface Client {
    commands: Collection<string, BotCommand>;
  }
}
