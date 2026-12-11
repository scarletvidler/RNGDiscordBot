begin;

-- New purchases and renewals use the updated Lite allowance.
-- Preserve issued grants, balances, usage and purchase snapshots.
update monetization.sku_features
set grant_settings = jsonb_set(grant_settings, '{quantity}', '8000'::jsonb)
where grant_action = 'grant_plan'
  and grant_settings->>'policy_name' = 'liteGuild';

commit;
