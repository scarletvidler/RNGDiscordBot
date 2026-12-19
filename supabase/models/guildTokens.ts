import { getSupabaseAdmin } from "../client.ts";

export interface GuildTokenState {
  id: string;
  token_limit: number;
  token_total_usage: number;
  token_balance: number;
  has_active_subscription: boolean;
  managed_plan: boolean;
  legacy_features: boolean;
  reserved_tokens: number;
}

export interface GuildTokenOperation {
  created: boolean;
  status: "reserved" | "settled" | "released";
  quantity: number;
  state: GuildTokenState;
}

export const VOTE_REWARD = 200;
export const MONTHLY_VOTE_CAP = 3000;

export async function getVoteEarnings(guildId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");
  const { data, error } = await supabase
    .rpc("monetization_vote_earnings", { guild: guildId })
    .abortSignal(AbortSignal.timeout(12_000));
  if (error) throw error;
  return data;
}

export async function claimVote(
  guildId: string,
  userId: string,
  vote: { votedAt: Date; expiresAt: Date },
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");
  const { data, error } = await supabase
    .rpc("monetization_claim_vote", {
      app: process.env.CLIENT_ID!,
      guild: guildId,
      voter: userId,
      voted_at: vote.votedAt.toISOString(),
      expires_at: vote.expiresAt.toISOString(),
      monthly_cap: MONTHLY_VOTE_CAP,
    })
    .abortSignal(AbortSignal.timeout(12_000));
  if (error) throw error;
  const result = data as unknown as {
    status: "credited" | "claimed" | "full";
    state: GuildTokenState;
  };
  if (result?.state?.id !== guildId)
    throw new Error("Invalid reward recipient");
  return result;
}

export async function getGuildTokenState(
  guildId: string,
): Promise<GuildTokenState | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_get_guild_token_state", { guild: guildId })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
  return data as unknown as GuildTokenState | null;
}

export async function reserveGuildTokens(
  guildId: string,
  operationId: string,
  quantity: number,
): Promise<GuildTokenOperation> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_reserve_guild_tokens", {
      guild: guildId,
      operation: operationId,
      quantity,
    })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
  return data as unknown as GuildTokenOperation;
}

export async function settleGuildTokens(
  guildId: string,
  operationId: string,
  quantity: number,
): Promise<GuildTokenOperation> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_settle_guild_tokens", {
      guild: guildId,
      operation: operationId,
      quantity,
    })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
  return data as unknown as GuildTokenOperation;
}

export async function releaseGuildTokens(
  guildId: string,
  operationId: string,
): Promise<GuildTokenOperation> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_release_guild_tokens", {
      guild: guildId,
      operation: operationId,
    })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
  return data as unknown as GuildTokenOperation;
}
