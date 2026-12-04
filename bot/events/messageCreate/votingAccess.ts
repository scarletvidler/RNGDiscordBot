import type { TTSInput } from "../../types.ts";
import type { DBGuildWithSettings } from "../../../supabase/models/guilds.ts";
import {
  canUseTtsAfterVoteCheck,
  voteRequiredMessage,
} from "../../modules/tts/voteGate.ts";
import { replyToTtsMessage } from "./replyToTtsMessage.ts";

export async function ensureVotingAccess(
  message: TTSInput,
  guild: DBGuildWithSettings,
): Promise<boolean> {
  if (process.env.DEV_MODE?.trim().toLowerCase() === "true") return true;

  try {
    if (await canUseTtsAfterVoteCheck(message, guild)) return true;
  } catch (error) {
    console.error("Failed to verify Top.gg vote:", error);
    await replyToTtsMessage(
      message,
      "I couldn't verify your Top.gg vote right now. Please try your TTS message again in a moment.",
    );
    return false;
  }

  await replyToTtsMessage(
    message,
    voteRequiredMessage(message.client.user!.id, guild),
  );
  return false;
}
