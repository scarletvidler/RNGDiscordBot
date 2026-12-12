import type { User } from "discord.js";
import { getSupabaseAdmin } from "../client.ts";

export async function upsertDiscordUser(user: User): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;

  const { error } = await supabase.from("discord_users").upsert({
    id: user.id,
    username: user.username,
    global_name: user.globalName,
    avatar_url: user.displayAvatarURL(),
    is_bot: user.bot,
    last_seen_at: new Date().toISOString(),
  });

  if (error) throw error;
}
