import { getSupabaseAdmin } from "../client.ts";

export async function getGuildPolicy(applicationId: string, guildId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_get_guild_policy", {
      app: applicationId,
      guild: guildId,
    })
    .abortSignal(AbortSignal.timeout(12_000));
  if (error) throw error;
  const result = data as {
    application_id: string;
    guild_id: string;
    policy_name: string;
    expires_at: string | null;
  } | null;
  if (
    !result ||
    result.application_id !== applicationId ||
    result.guild_id !== guildId ||
    typeof result.policy_name !== "string" ||
    !(
      result.expires_at === null ||
      (typeof result.expires_at === "string" &&
        Number.isFinite(Date.parse(result.expires_at)))
    )
  )
    throw new Error("Invalid guild policy response");
  return result;
}
