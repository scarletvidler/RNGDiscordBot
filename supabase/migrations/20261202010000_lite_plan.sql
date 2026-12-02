-- Lite is a paid policy below Starter. Existing allowances remain unchanged.
begin;

alter table monetization.sku_features
  drop constraint sku_features_plan_policy,
  add constraint sku_features_plan_policy check (
    grant_action<>'grant_plan' or not (grant_settings ? 'policy_name')
    or coalesce(grant_settings->>'policy_name' in ('liteGuild','starterGuild','basicGuild','plusGuild'),false)
  );
alter table monetization.guild_policies
  drop constraint guild_policies_policy_name_check,
  add constraint guild_policies_policy_name_check
    check (policy_name in ('freeGuild','liteGuild','starterGuild','basicGuild','plusGuild'));
alter table monetization.manual_plan_grants
  drop constraint manual_plan_grants_policy_name_check,
  add constraint manual_plan_grants_policy_name_check
    check (policy_name in ('liteGuild','starterGuild','basicGuild','plusGuild'));

create or replace function monetization.refresh_guild_policy(app text,guild text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare selected_policy text := 'freeGuild'; candidate text; purchase record; expiry timestamptz;
  result monetization.guild_policies;
begin
  insert into monetization.guild_policies(application_id,guild_id,policy_name)
    values(app,guild,'freeGuild') on conflict do nothing;
  -- Serialize recomputations for overlapping purchases before reading sources.
  perform 1 from monetization.guild_policies p where p.application_id=app and p.guild_id=guild for update;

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

create or replace function public.monetization_grant_manual_plan(app text,guild text,actor text,operation text,settings jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare gift monetization.manual_plan_grants;
  quantity_value numeric; rollover_value numeric; start_at timestamptz:=now(); end_at timestamptz;
begin
  perform monetization.assert_application(app);
  if guild is null or guild !~ '^[0-9]{1,20}$'
    or actor is null or actor !~ '^[0-9]{1,20}$' or operation is null or operation !~ '^[0-9]{1,20}$' then
    raise exception 'Invalid manual subscription identifiers';
  end if;
  perform 1 from public.guilds g where g.id=guild and not g.is_banned for update;
  if not found then raise exception 'Manual subscription guild is missing or banned'; end if;
  select * into gift from monetization.manual_plan_grants m where m.application_id=app and m.operation_id=operation;
  if found then
    if (gift.guild_id,gift.actor_id,gift.settings) is distinct from (guild,actor,settings) then
      raise exception 'Manual subscription operation cannot change recipient, actor or plan';
    end if;
    return to_jsonb(gift);
  end if;
  if exists(select from monetization.manual_plan_grants m where m.application_id=app and m.guild_id=guild
    and m.revoked_at is null and m.starts_at<=now() and m.ends_at>now()) then
    raise exception 'This guild already has an active manual subscription; it must expire before granting another';
  end if;
  if jsonb_typeof(settings) is distinct from 'object' then raise exception 'Plan settings must be an object'; end if;
  if settings->>'policy_name' is null or settings->>'policy_name' not in ('liteGuild','starterGuild','basicGuild','plusGuild') then
    raise exception 'Plan requires a named IAM policy';
  end if;
  if jsonb_typeof(settings->'quantity') is distinct from 'number' or jsonb_typeof(settings->'rollover_months') is distinct from 'number' then
    raise exception 'Invalid plan allowance';
  end if;
  quantity_value:=(settings->>'quantity')::numeric; rollover_value:=(settings->>'rollover_months')::numeric;
  if quantity_value<1 or quantity_value>2147483647 or trunc(quantity_value)<>quantity_value or rollover_value not in (0,1) then
    raise exception 'Invalid plan allowance';
  end if;
  if jsonb_typeof(settings->'features') is distinct from 'array' then raise exception 'Features must be an array'; end if;
  if jsonb_array_length(settings->'features')>64 or exists(select from jsonb_array_elements(settings->'features') x
    where jsonb_typeof(x)<>'string' or x#>>'{}' !~ '^[a-z][a-z0-9_]{0,63}$') then raise exception 'Invalid plan features'; end if;
  perform monetization.refresh_guild_tokens(guild);
  end_at:=((start_at at time zone 'UTC')+interval '1 month') at time zone 'UTC';
  insert into monetization.manual_plan_grants(application_id,guild_id,actor_id,operation_id,policy_name,quantity,rollover_months,settings,starts_at,ends_at)
    values(app,guild,actor,operation,settings->>'policy_name',quantity_value::integer,rollover_value::integer,settings,start_at,end_at)
    on conflict(application_id,operation_id) do nothing returning * into gift;
  if gift.id is null then
    select * into strict gift from monetization.manual_plan_grants m where m.application_id=app and m.operation_id=operation;
    if (gift.guild_id,gift.actor_id,gift.settings) is distinct from (guild,actor,settings) then
      raise exception 'Manual subscription operation cannot change recipient, actor or plan';
    end if;
    return to_jsonb(gift);
  end if;
  perform monetization.add_plan_allowance(app,null,gift.id,guild,gift.starts_at,gift.ends_at,gift.quantity,gift.rollover_months);
  perform monetization.refresh_guild_tokens(guild);
  perform monetization.refresh_guild_policy(app,guild);
  return to_jsonb(gift);
end $$;

notify pgrst, 'reload schema';
commit;
