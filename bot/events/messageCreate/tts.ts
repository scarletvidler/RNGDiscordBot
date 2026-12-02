import type { TTSInput } from "../../types.ts";
import invariant from "tiny-invariant";
import type { ExtendedClient } from "../../types.ts";
import isValidTTS from "../../modules/tts/isValidTTS.ts";
import { TTSInstance } from "../../modules/tts/TTSInstance.ts";
import { setUpExtendedGuild } from "../../modules/startGuilds.ts";
import {
  hasReachedUsageLimit,
  usageLimitReachedMessage,
} from "../../modules/supportMessages.ts";
import { getErrorMessage } from "../../helpers/errors.ts";
import { refreshGuildState } from "../../modules/refreshGuildState.ts";
import { replyToTtsMessage } from "./replyToTtsMessage.ts";
import { ensureVotingAccess } from "./votingAccess.ts";

export async function handleTtsMessage(
  message: TTSInput,
  client: ExtendedClient,
): Promise<void> {
  try {
    if (!(await isValidTTS(message))) return;

    try {
      let guild = client.installedGuilds.find((g) => g.id === message.guildId);
      if (!guild) {
        console.error(
          `Guild not found for message: ${message.id}, guildId: ${message.guildId}`,
        );
        guild = await setUpExtendedGuild(message.guild, client);
        invariant(guild, "Guild not found in installedGuilds");
      } else {
        // Refresh mutable runtime fields at most once per minute per guild.
        await refreshGuildState(guild);
      }

      if (hasReachedUsageLimit(guild)) {
        await replyToTtsMessage(message, usageLimitReachedMessage(guild));
        return;
      }

      if (!(await ensureVotingAccess(message, guild))) return;

      const tts = await TTSInstance.create(message, guild, client);
      await tts.run();
    } catch (error) {
      console.error("Error processing TTS message:", error);
      await replyToTtsMessage(
        message,
        "There was an error processing your TTS message. Please try again later.",
      );
    }
  } catch (error) {
    console.error("TTS validation error:", getErrorMessage(error));
    await replyToTtsMessage(
      message,
      `TTS validation failed: ${getErrorMessage(error)}`,
    );
  }
}
