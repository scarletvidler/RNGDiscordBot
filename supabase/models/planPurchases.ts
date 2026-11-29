import { getSupabaseAdmin } from "../client.ts";
import type { PurchaseFulfillment } from "./skuFulfillment.ts";

export async function redeemTopup(
  entitlementId: string,
  buyerId: string,
  guildId: string,
): Promise<PurchaseFulfillment> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_redeem_topup", {
      app: process.env.CLIENT_ID!,
      entitlement: entitlementId,
      buyer: buyerId,
      guild: guildId,
    })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
  return data as unknown as PurchaseFulfillment;
}

export async function getSubscriptionEntitlements(
  subscriptionId: string,
): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_get_subscription_entitlements", {
      app: process.env.CLIENT_ID!,
      subscription: subscriptionId,
    })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
  return data as string[];
}

export async function getPendingConsumptions(
  after?: string,
  pageSize = 100,
): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { data, error } = await supabase
    .rpc("monetization_pending_consumptions", {
      app: process.env.CLIENT_ID!,
      after_id: after,
      page_size: pageSize,
    })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
  return data as string[];
}

/** Call only after Discord acknowledges consuming an already delivered top-up. */
export async function recordConsumedPurchase(
  entitlementId: string,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase client not initialized");

  const { error } = await supabase
    .rpc("monetization_record_consumed_purchase", {
      app: process.env.CLIENT_ID!,
      entitlement: entitlementId,
    })
    .abortSignal(AbortSignal.timeout(12_000));

  if (error) throw error;
}
