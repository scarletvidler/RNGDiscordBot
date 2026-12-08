import { getSupabaseAdmin } from "../client.ts";
import { subscriptionPlans } from "../subscriptionPlans.ts";

export interface ManualPlanGrant {
  guild_id: string;
  policy_name: string;
  quantity: number;
  starts_at: string;
  ends_at: string;
}

export async function grantManualPlan(
  guildId: string,
  policyName: string,
  actorId: string,
  operationId: string,
): Promise<ManualPlanGrant> {
  if (!Object.hasOwn(subscriptionPlans, policyName))
    throw new Error("Unknown subscription plan");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_grant_manual_plan", {
      app: process.env.CLIENT_ID!,
      guild: guildId,
      actor: actorId,
      operation: operationId,
      settings: {
        ...subscriptionPlans[policyName as keyof typeof subscriptionPlans],
        policy_name: policyName,
      },
    })
    .abortSignal(AbortSignal.timeout(12_000));
  if (error) throw new Error(error.message);
  return data as unknown as ManualPlanGrant;
}

export async function revokeManualPlan(guildId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { error } = await supabase
    .rpc("monetization_revoke_manual_plan", {
      app: process.env.CLIENT_ID!,
      guild: guildId,
    })
    .abortSignal(AbortSignal.timeout(12_000));
  if (error) throw new Error(error.message);
}
