-- Permanent feature access is independent of paid plans and token allowances.
begin;

create table monetization.lifetime_feature_grants (
  application_id text not null check (application_id ~ '^[0-9]{1,20}$'),
  guild_id text not null references public.guilds(id) on delete cascade,
  actor_id text not null check (actor_id ~ '^[0-9]{1,20}$'),
  granted_at timestamptz not null default now(),
  primary key(application_id,guild_id)
);
alter table monetization.lifetime_feature_grants enable row level security;
revoke all on monetization.lifetime_feature_grants from public,anon,authenticated,service_role;

create or replace function monetization.refresh_guild_policy(app text,guild text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare selected_policy text := 'freeGuild'; candidate text; purchase record; expiry timestamptz;
  result monetization.guild_policies;
begin
  insert into monetization.guild_policies(application_id,guild_id,policy_name)
    values(app,guild,'freeGuild') on conflict do nothing;
  -- Serialize recomputations for overlapping purchases before reading sources.
  perform 1 from monetization.guild_policies p where p.application_id=app and p.guild_id=guild for update;

  if exists(select from monetization.lifetime_feature_grants l
    where l.application_id=app and l.guild_id=guild) then
    update monetization.guild_policies p set policy_name='plusGuild',expires_at=null
      where p.application_id=app and p.guild_id=guild returning * into result;
    return to_jsonb(result);
  end if;

  for purchase in
    select f.action_snapshot->'grant_settings' as settings
    from monetization.purchase_deliveries f
    join monetization.discord_entitlements e on (e.application_id,e.id)=(f.application_id,f.entitlement_id)
    join monetization.discord_purchases s on s.application_id=e.application_id and s.type='subscription' and s.id=e.subscription_id
    where f.application_id=app and f.target_type='guild' and f.target_id=guild
      and f.action_snapshot->>'grant_action'='grant_plan' and f.desired_state='granted' and f.applied_state='granted'
      and f.action_snapshot->'grant_settings' ? 'policy_name'
      and not e.deleted and not e.consumed and (e.starts_at is null or e.starts_at<=now()) and (e.ends_at is null or e.ends_at>now())
      and not s.deleted and s.current_period_start<=now() and s.current_period_end>now()
    union all
    select m.settings from monetization.manual_plan_grants m
    where m.application_id=app and m.guild_id=guild and m.revoked_at is null
      and m.starts_at<=now() and m.ends_at>now()
  loop
    candidate:=purchase.settings->>'policy_name';
    if candidate is null or candidate not in ('liteGuild','starterGuild','basicGuild','plusGuild') then raise exception 'Unknown plan policy'; end if;
    if selected_policy='freeGuild' or array_position(array['liteGuild','starterGuild','basicGuild','plusGuild'],candidate)
      > array_position(array['liteGuild','starterGuild','basicGuild','plusGuild'],selected_policy) then selected_policy:=candidate; end if;
  end loop;

  -- Include future starts as well as ends: a cached free policy can gain access.
  select min(boundary) into expiry
  from monetization.purchase_deliveries f
  join monetization.discord_entitlements e on (e.application_id,e.id)=(f.application_id,f.entitlement_id)
  join monetization.discord_purchases s on s.application_id=e.application_id and s.type='subscription' and s.id=e.subscription_id
  cross join lateral unnest(array[e.starts_at,e.ends_at,s.current_period_start,s.current_period_end]) boundary
  where f.application_id=app and f.target_type='guild' and f.target_id=guild
    and f.action_snapshot->>'grant_action'='grant_plan' and f.action_snapshot->'grant_settings' ? 'policy_name'
    and f.desired_state='granted' and f.applied_state='granted' and not e.deleted and not e.consumed
    and not s.deleted and boundary>now();

  select least(expiry, min(boundary)) into expiry
  from monetization.manual_plan_grants m
  cross join lateral unnest(array[m.starts_at,m.ends_at]) boundary
  where m.application_id=app and m.guild_id=guild and m.revoked_at is null and boundary>now();

  update monetization.guild_policies p set policy_name=selected_policy,expires_at=expiry
    where p.application_id=app and p.guild_id=guild returning * into result;
  return to_jsonb(result);
end $$;

create function public.monetization_grant_lifetime_features(app text,guild text,actor text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare gift monetization.lifetime_feature_grants;
begin
  perform monetization.assert_application(app);
  if guild is null or guild !~ '^[0-9]{1,20}$' or actor is null or actor !~ '^[0-9]{1,20}$' then
    raise exception 'Invalid lifetime feature identifiers';
  end if;
  perform 1 from public.guilds g where g.id=guild and not g.is_banned for update;
  if not found then raise exception 'Lifetime feature guild is missing or banned'; end if;
  insert into monetization.lifetime_feature_grants(application_id,guild_id,actor_id)
    values(app,guild,actor) on conflict(application_id,guild_id) do nothing;
  select * into strict gift from monetization.lifetime_feature_grants l
    where l.application_id=app and l.guild_id=guild;
  perform monetization.refresh_guild_policy(app,guild);
  return to_jsonb(gift);
end $$;

revoke all on function public.monetization_grant_lifetime_features(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.monetization_grant_lifetime_features(text,text,text) to service_role;

notify pgrst, 'reload schema';
commit;
