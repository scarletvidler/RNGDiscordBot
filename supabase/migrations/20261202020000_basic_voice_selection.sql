begin;

-- Keep configured Basic products aligned without changing historical grants.
update monetization.sku_features
set grant_settings = jsonb_set(
  grant_settings,
  '{features}',
  coalesce(grant_settings->'features', '[]'::jsonb) || '["voice_selection"]'::jsonb
)
where grant_action = 'grant_plan'
  and grant_settings->>'policy_name' = 'basicGuild'
  and not coalesce(grant_settings->'features', '[]'::jsonb) ? 'voice_selection';

commit;
