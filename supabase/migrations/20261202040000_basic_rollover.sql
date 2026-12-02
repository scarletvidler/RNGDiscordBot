begin;

-- Future Basic allowances roll over; preserve already-issued token grants.
update monetization.sku_features
set grant_settings = jsonb_set(grant_settings, '{rollover_months}', '1'::jsonb)
where grant_action = 'grant_plan'
  and grant_settings->>'policy_name' = 'basicGuild';

commit;
