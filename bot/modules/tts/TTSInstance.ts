import { insertGuildChatLog } from "../../../supabase/models/chatLogs.ts";
import { upsertDiscordUser } from "../../../supabase/models/users.ts";
import type { Message, GuildTextBasedChannel } from "discord.js";
import type { ExtendedClient, TTSInput } from "../../types.ts";
import {
  DBGuildWithSettings,
  DBupdateGuild,
} from "../../../supabase/models/guilds.ts";
import {
  shouldSendUsageMessage,
  TOKEN_WARNING_START,
  usageMessage,
  voteReminder,
} from "../supportMessages.ts";
import VoiceInstance from "../voice/VoiceInstance.ts";
import { prepareSpeech } from "./convertToSpeech.ts";
import { generateSpeech } from "./generateSpeech.ts";
import {
  applyGuildTokenState,
  refreshGuildState,
} from "../refreshGuildState.ts";
import { type GuildTokenState } from "../../../supabase/models/guildTokens.ts";
import canSendMessage from "../permissions/middleware.ts";
import { canLerchePerformAction } from "../permissions/index.ts";
import { getCleanDisplayName } from "../../helpers/getClean.ts";
import type {
  DBVoiceUser,
  DBVoiceRole,
} from "../../../supabase/models/voice.ts";
import {
  getRolesVoices,
  getUserVoice,
} from "../../../supabase/models/voice.ts";

export class TTSInstance {
  private message: TTSInput;
  public channel: GuildTextBasedChannel;
  public reply?: Message;
  private guild: DBGuildWithSettings;
  private client: ExtendedClient;
  private voice: DBVoiceUser | DBVoiceRole | null = null;
  private readonly isCommand: boolean;
  private readonly isRoomMessage: boolean;

  constructor(
    message: TTSInput,
    guild: DBGuildWithSettings,
    client: ExtendedClient,
  ) {
    this.message = message;
    this.guild = guild;
    this.channel = message.channel;
    this.client = client;
    this.isCommand = message.commandInteraction !== undefined;
    this.isRoomMessage = this.isCommand || !!message.prefixed;
  }

  checkIfRepliesAreEnabled(): boolean {
    return this.guild.settings.tts.replies_enabled ?? true; // Default to true if not set
  }

  static async create(
    message: TTSInput,
    guild: DBGuildWithSettings,
    client: ExtendedClient,
  ): Promise<TTSInstance> {
    const instance = new TTSInstance(message, guild, client);
    if (!instance.isCommand) {
      instance.reply = await instance.sendMessage(
        "Getting your message ready…",
      );
    }
    return instance;
  }

  async sendMessage(messageToSend: string) {
    try {
      if (!this.checkIfRepliesAreEnabled()) {
        console.log("Replies are disabled for this guild. Skipping reply.");
        return;
      }
      const results = await canSendMessage(this.message);
      if (!results.allowed) {
        console.warn(
          `Lerche does not have permission to send messages in the channel "${this.channel.name}". Missing permissions: ${results.missingPermissions.join(", ")}. Skipping reply.`,
        );
        return;
      }
      const sentMessage = await this.channel.send(messageToSend);
      return sentMessage;
    } catch (error) {
      console.log(
        `Failed to send message in channel ${this.channel.id} (${this.channel.name}, guild: ${this.guild.name}, message: ${this.message.id})`,
      );
      console.error("Error sending TTS message:", error);
    }
  }

  async run() {
    try {
      const requestedChannelId = this.message.member?.voice.channelId;
      if (this.message.member?.voice.channel && !(await this._canRunTTS())) {
        return;
      }
      if (
        this.isRoomMessage &&
        requestedChannelId !== this.message.member?.voice.channelId
      ) {
        await this.updateReply(
          "You switched voice channels. Try `/t` again in the new one.",
        );
        return;
      }

      if (this.message.member && this.message.member.voice.channel) {
        let voiceInstance = this.client.activeVoiceConnections.get(
          this.guild.id,
        );
        if (
          this.isRoomMessage &&
          voiceInstance &&
          voiceInstance.currentChannel.id !==
            this.message.member.voice.channel.id
        ) {
          await this.updateReply(
            "I’m in another voice channel. Join me there or wait until I disconnect.",
          );
          return;
        }
        if (!voiceInstance) {
          voiceInstance = new VoiceInstance(
            this.guild,
            this.client,
            this.message.member.voice.channel!,
          );
        }
        voiceInstance.resetIdleCountdown();

        if (
          this.guild.settings.tts.tts_ping_sound_enabled &&
          voiceInstance.player.soundQueue.length === 0 &&
          !voiceInstance.player.isPlaying
        ) {
          const pingAsset = voiceInstance.player.getSoundAsset("ping.ogg");
          if (pingAsset) voiceInstance.player.playSoundFile(pingAsset);
        }

        if (this.guild.settings.tts.tts_say_users_name == true) {
          const userName = getCleanDisplayName(this.message.member);
          this.message.content = `${userName} says: ${this.message.content}`;
        }

        await this._setVoiceData();
        await refreshGuildState(this.guild);
        const prepared = await prepareSpeech(
          this.message,
          this.voice,
          this.guild.settings.tts,
          this.guild,
        );
        if (!prepared.text && !this.isCommand) {
          await this.updateReply(
            "There’s nothing to read after the voice tags. Add some words and try again.",
          );
          return;
        }
        const generated = await generateSpeech(
          this.guild.id,
          this.message.id,
          prepared,
        );
        if (!generated) return;
        const { audio, playedMessage } = generated.speech;
        applyGuildTokenState(this.guild, generated.state);
        voiceInstance.player.playSoundFile(audio);
        voiceInstance.resetIdleCountdown();
        await this.logMessageToSupabase(playedMessage);
        const messageCount = await this.updateMessageCount();

        if (this.reply && !this.isCommand) {
          await this.updateReply("Added to the voice queue.");
        }

        await this.sendUsageUpdate(
          generated.state,
          generated.speech.tokensUsed,
          messageCount,
        );
      } else {
        console.warn("User is not in a voice channel. Cannot play TTS.");
        await this.updateReply(
          "Join a voice channel so I can read your message aloud.",
        );
      }
    } catch (error) {
      console.error("Error running TTS:", error);
      throw new Error("Failed to run TTS.");
    }
  }

  async updateReply(content: string): Promise<void> {
    if (this.isCommand) {
      await this.message.commandInteraction?.editReply(content);
    } else {
      await this.reply?.edit(content).catch(() => {
        console.warn(
          `Could not update TTS reply for message ${this.message.id}`,
        );
      });
    }
  }

  async _canRunTTS(): Promise<boolean> {
    try {
      const canJoin = await canLerchePerformAction(
        this.message.guild,
        ["Connect", "Speak", "ViewChannel"],
        this.message.member?.voice.channel!,
      );

      if (!canJoin.allowed) {
        console.warn(
          `Lerche does not have permission to join the voice channel "${this.message.member?.voice.channel?.name}". Missing permissions: ${canJoin.missingPermissions.join(", ")}. Cannot play TTS.`,
        );
        await this.updateReply(
          `I can’t speak in **${this.message.member?.voice.channel?.name}** yet. Ask an admin to give me **${canJoin.missingPermissions.join(", ")}** there.`,
        );
        return false;
      }
      return true;
    } catch (error) {
      console.error("Error checking if TTS can run:", error);
      return false;
    }
  }

  async _setVoiceData(): Promise<boolean> {
    // Check  message's user id for voice
    // if not found, check the user's roles for voice
    const userId = this.message.author.id;

    const cachedUser = this.guild.users.find((user) => user.id === userId);
    if (cachedUser?.voiceLoaded || cachedUser?.voice) {
      this.voice = cachedUser.voice;
      cachedUser.voiceLoaded = true;
      return true;
    }
    const userVoice = await getUserVoice(this.guild.id, userId);

    if (userVoice) {
      this.voice = userVoice;
      if (cachedUser) {
        cachedUser.voice = userVoice;
        cachedUser.voiceLoaded = true;
      } else {
        this.guild.users.push({
          id: userId,
          voice: userVoice,
          voiceLoaded: true,
        });
      }
      return true;
    }
    const roleVoice = await getRolesVoices(
      this.guild.id,
      Array.from(this.message.member!.roles.cache.keys()),
    );
    if (roleVoice.length > 0) {
      this.voice = roleVoice[0];
      if (cachedUser) {
        cachedUser.voice = roleVoice[0];
        cachedUser.voiceLoaded = true;
      } else {
        this.guild.users.push({
          id: userId,
          voice: roleVoice[0],
          voiceLoaded: true,
        });
      }
      return true;
    }
    this.voice = null;
    if (cachedUser) {
      cachedUser.voice = null;
      cachedUser.voiceLoaded = true;
    } else {
      this.guild.users.push({ id: userId, voice: null, voiceLoaded: true });
    }
    return false;
  }

  // TODO: MOVE TO GUILD CLASS
  getMessageCount(): number {
    try {
      return this.guild.settings.logging?.message_count ?? 0;
    } catch (error) {
      console.error("Error retrieving message count:", error);
      throw new Error("Failed to retrieve message count.");
    }
  }

  async updateMessageCount(count?: number): Promise<number> {
    try {
      const newCount = count ?? this.getMessageCount() + 1;
      this.guild.settings.logging.message_count = newCount;
      await DBupdateGuild({ id: this.guild.id, message_count: newCount });
      return newCount;
    } catch (error) {
      console.error("Error setting message count:", error);
      throw new Error("Failed to set message count.");
    }
  }

  getUsageLimits(): number {
    try {
      const { token_limit, token_total_usage } = this.guild.settings.logging;
      return Math.max(token_limit - token_total_usage, 0);
    } catch (error) {
      console.error("Error retrieving usage limits:", error);
      throw new Error("Failed to retrieve usage limits.");
    }
  }

  checkUsageLimits(): { operationAllowed: boolean; reason?: string } {
    let operationAllowed = false;
    let reason = "";
    try {
      const tokenBalance = this.getUsageLimits();
      if (tokenBalance <= 0) {
        reason = "Insufficient token balance.";
      } else {
        operationAllowed = true;
      }
    } catch (error) {
      console.error("Error checking usage limits:", error);
      throw new Error("Failed to check usage limits.");
    }
    return { operationAllowed, reason };
  }

  private async logMessageToSupabase(spokenMessage: string) {
    try {
      await upsertDiscordUser(this.message.author);
      await insertGuildChatLog({
        message: this.message,
        spokenMessage,
        ttsMode: this.isRoomMessage ? "room_prefix" : "channel",
      });
    } catch {
      console.error("Could not save the TTS chat log.");
    }
  }

  private async sendUsageUpdate(
    state: GuildTokenState,
    tokensUsed: number,
    messageCount: number,
  ): Promise<void> {
    try {
      const total = state.token_total_usage;
      if (shouldSendUsageMessage(total - tokensUsed, total, this.guild)) {
        await this.channel.send(usageMessage(total, this.guild));
        return;
      }

      if (state.token_balance <= TOKEN_WARNING_START) return;
      if (this.checkIfRepliesAreEnabled()) {
        const reminder = await voteReminder(this.guild, total, tokensUsed);
        if (reminder) {
          await this.channel.send(reminder);
          return;
        }
      }

      if (
        messageCount % 100 === 0 &&
        this.guild.has_active_subscription !== true
      ) {
        await this.channel.send(
          "Enjoying Lerche? 👋 [Leave a review on Top.gg](<https://top.gg/bot/1511773768438251660#reviews>) to help others find me.",
        );
      }
    } catch {
      console.error("Could not send the token usage notice");
    }
  }
}
