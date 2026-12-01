-- Manual gifts use the same allowance ledger as Discord purchases.
begin;

create table monetization.manual_plan_grants (
  id bigint generated always as identity primary key,
  application_id text not null check (application_id ~ '^[0-9]{1,20}$'),
  guild_id text not null references public.guilds(id) on delete cascade,
  actor_id text not null check (actor_id ~ '^[0-9]{1,20}$'),
  operation_id text not null check (operation_id ~ '^[0-9]{1,20}$'),
  policy_name text not null check (policy_name in ('starterGuild','basicGuild','plusGuild')),
  quantity integer not null check (quantity>0),
  rollover_months integer not null check (rollover_months in (0,1)),
  settings jsonb not null check (jsonb_typeof(settings)='object'),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  revoked_at timestamptz,
  unique(application_id,operation_id),
  unique(application_id,id,guild_id)
);
create index manual_plan_grants_guild on monetization.manual_plan_grants(application_id,guild_id,ends_at) where revoked_at is null;
alter table monetization.manual_plan_grants enable row level security;
revoke all on monetization.manual_plan_grants from public,anon,authenticated,service_role;
revoke all on sequence monetization.manual_plan_grants_id_seq from public,anon,authenticated,service_role;

alter table monetization.guild_token_grants
  alter column entitlement_id drop not null,
  add column manual_plan_grant_id bigint,
  add constraint guild_token_grants_source check (
    num_nonnulls(entitlement_id,manual_plan_grant_id)=1 and (manual_plan_grant_id is null or kind='plan')),
  add constraint guild_token_grants_manual_source foreign key(application_id,manual_plan_grant_id,guild_id)
    references monetization.manual_plan_grants(application_id,id,guild_id) on delete cascade,
  add constraint guild_token_grants_manual_period unique(manual_plan_grant_id,period_start);

create function monetization.add_plan_allowance(app text,entitlement text,manual_id bigint,guild text,
  period_start_at timestamptz,period_end_at timestamptz,quantity integer,rollover integer) returns bigint
language plpgsql security definer set search_path='' as $$
declare state monetization.guild_plan_state; pause integer; expire_at timestamptz; grant_id bigint;
begin
  -- Both callers already hold the guild row and validate the source and settings.
  insert into monetization.guild_plan_state(guild_id) values(guild) on conflict do nothing;
  select * into strict state from monetization.guild_plan_state s where s.guild_id=guild for update;
  if not state.free_paused then
    select least(5000,greatest(g.token_limit::bigint-g.token_total_usage
      -(select coalesce(sum(t.remaining),0) from monetization.guild_token_grants t where t.guild_id=guild)
      -(select coalesce(sum(u.quantity),0) from monetization.token_usage u where u.guild_id=guild and u.status='reserved'),0))::integer
      into pause from public.guilds g where g.id=guild;
    update public.guilds set token_limit=token_limit-pause where id=guild;
    update monetization.guild_plan_state set free_paused=true,paused_free_tokens=pause where guild_id=guild;
  end if;
  update monetization.guild_plan_state set managed_plan=true,legacy_features=false where guild_id=guild;
  expire_at:=period_end_at;
  if rollover=1 then expire_at:=((expire_at at time zone 'UTC')+interval '1 month') at time zone 'UTC'; end if;
  insert into monetization.guild_token_grants(application_id,entitlement_id,manual_plan_grant_id,guild_id,kind,period_start,period_end,expires_at,quantity,remaining)
    values(app,entitlement,manual_id,guild,'plan',period_start_at,period_end_at,expire_at,quantity,quantity)
    on conflict do nothing returning id into grant_id;
  if grant_id is not null then update public.guilds set token_limit=token_limit+quantity where id=guild; end if;
  return grant_id;
end $$;

create or replace function monetization.token_grant_is_active(grant_id bigint) returns boolean
language sql security definer set search_path='' as $$
  select coalesce((select not g.reversed and (g.expires_at is null or g.expires_at>now()) and
    case when g.manual_plan_grant_id is not null then
      m.revoked_at is null and m.starts_at<=now() and m.ends_at>now()
    else
      not e.deleted and (g.kind='topup' or (f.desired_state='granted'
        and (e.starts_at is null or e.starts_at<=now()) and (e.ends_at is null or e.ends_at>now())))
    end
    from monetization.guild_token_grants g
    left join monetization.manual_plan_grants m on (m.application_id,m.id,m.guild_id)=(g.application_id,g.manual_plan_grant_id,g.guild_id)
    left join monetization.discord_entitlements e on (e.application_id,e.id)=(g.application_id,g.entitlement_id)
    left join monetization.purchase_deliveries f on (f.application_id,f.entitlement_id)=(g.application_id,g.entitlement_id)
    where g.id=grant_id),false);
$$;

create or replace function monetization.refresh_guild_tokens(guild text) returns void
language plpgsql security definer set search_path='' as $$
declare g monetization.guild_token_grants; u monetization.token_usage; state monetization.guild_plan_state; active_plan boolean; expired integer:=0;
begin
  perform 1 from public.guilds where id=guild for update;
  if not found then raise exception 'Token recipient guild not found'; end if;
  for u in select * from monetization.token_usage p where p.guild_id=guild and p.status='reserved' and p.expires_at<=now() for update loop
    -- A lost process may have already generated paid audio. Keep its quoted
    -- charge; only an explicit provider failure can safely release a hold.
    update public.guilds set token_total_usage=token_total_usage+u.quantity where id=guild;
    update monetization.token_usage set status='settled',estimated=true where guild_id=guild and operation_id=u.operation_id;
  end loop;
  for g in select * from monetization.guild_token_grants p where p.guild_id=guild and p.remaining>0 order by p.id for update loop
    if not monetization.token_grant_is_active(g.id) then
      expired:=expired+g.remaining;
      update monetization.guild_token_grants set remaining=0,revoked_quantity=revoked_quantity+g.remaining where id=g.id;
    end if;
  end loop;
  if expired>0 then update public.guilds set token_limit=token_limit-expired where id=guild; end if;

  select * into state from monetization.guild_plan_state s where s.guild_id=guild for update;
  if found and state.managed_plan then
    select exists(select from monetization.purchase_deliveries f
      join monetization.discord_entitlements e on (e.application_id,e.id)=(f.application_id,f.entitlement_id)
      where f.target_type='guild' and f.target_id=guild and f.applied_state='granted' and f.desired_state='granted'
        and f.action_snapshot->>'grant_action'='grant_plan' and not e.deleted
        and (e.starts_at is null or e.starts_at<=now()) and (e.ends_at is null or e.ends_at>now()))
      or exists(select from monetization.manual_plan_grants m where m.guild_id=guild and m.revoked_at is null
        and m.starts_at<=now() and m.ends_at>now()) into active_plan;
    if not active_plan and state.free_paused then
      update public.guilds set token_limit=token_limit+state.paused_free_tokens where id=guild;
      update monetization.guild_plan_state set paused_free_tokens=0,free_paused=false where guild_id=guild;
    end if;
    update public.guilds set has_active_subscription=active_plan where id=guild;
  end if;
  update public.guilds guild_row set token_balance=greatest(guild_row.token_limit::bigint-guild_row.token_total_usage-
    (select coalesce(sum(usage_row.quantity),0) from monetization.token_usage usage_row where usage_row.guild_id=guild and usage_row.status='reserved'),0)::integer where guild_row.id=guild;
end $$;

create or replace function monetization.apply_plan_action(app text,entitlement text,removing boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare e monetization.discord_entitlements; f monetization.purchase_deliveries; subscription monetization.discord_purchases;
  g monetization.guild_token_grants; settings jsonb; features jsonb; quantity integer;
  rollover integer; quantity_value numeric; rollover_value numeric; grant_id bigint; deduction integer; expected text;
begin
  perform monetization.assert_application(app);
  select * into strict e from monetization.discord_entitlements p where p.application_id=app and p.id=entitlement for update;
  select * into strict f from monetization.purchase_deliveries p where p.application_id=app and p.entitlement_id=entitlement for update;
  expected:=case when removing then 'remove_plan' else 'grant_plan' end;
  if f.action_snapshot->>'grant_action' is distinct from 'grant_plan'
    or f.action_snapshot->>(case when removing then 'remove_action' else 'grant_action' end) is distinct from expected then raise exception 'Fulfillment action does not match plan handler'; end if;
  if f.target_type is distinct from 'guild' or f.target_id is distinct from e.guild_id or e.guild_id is null then raise exception 'Plan requires a guild entitlement'; end if;
  if not exists(select from monetization.skus s where s.application_id=app and s.id=e.sku_id and s.type=5 and (s.flags & 128)=128) then raise exception 'Plan requires a guild subscription SKU'; end if;
  select * into subscription from monetization.discord_purchases s where s.application_id=app and s.type='subscription' and s.id=e.subscription_id;
  if not removing then
    if f.action_snapshot->>'mode' is distinct from 'while_active' or f.action_snapshot->>'remove_action' is distinct from 'remove_plan' then raise exception 'Plan requires active access and a matching removal action'; end if;
    if f.desired_state='removed' or f.applied_state='removed' then raise exception 'Fulfillment has been removed'; end if;
    if e.deleted or e.consumed or e.starts_at>now() or e.ends_at<=now() then raise exception 'Entitlement is not eligible for granting'; end if;
    -- Entitlement and subscription events can arrive in either order. Wait for
    -- canonical billing dates; inventing a period would duplicate the first grant.
    if subscription.id is null or subscription.deleted or subscription.current_period_start>now() or subscription.current_period_end<=now() then return to_jsonb(f); end if;
    settings:=f.action_snapshot->'grant_settings';
    if jsonb_typeof(settings->'quantity') is distinct from 'number' or jsonb_typeof(settings->'rollover_months') is distinct from 'number' then raise exception 'Invalid plan allowance'; end if;
    quantity_value:=(settings->>'quantity')::numeric;
    rollover_value:=(settings->>'rollover_months')::numeric;
    if quantity_value<1 or quantity_value>2147483647 or trunc(quantity_value)<>quantity_value or rollover_value not in (0,1) then raise exception 'Invalid plan allowance'; end if;
    quantity:=quantity_value::integer; rollover:=rollover_value::integer;
    features:=settings->'features';
    if jsonb_typeof(features) is distinct from 'array' then raise exception 'Features must be an array'; end if;
    if jsonb_array_length(features)>64 or exists(select from jsonb_array_elements(features) x where jsonb_typeof(x)<>'string' or x#>>'{}' !~ '^[a-z][a-z0-9_]{0,63}$') then raise exception 'Invalid plan features'; end if;
  end if;
  perform monetization.refresh_guild_tokens(f.target_id);
  if removing then
    if f.applied_state='removed' then return to_jsonb(f); end if;
    for g in select * from monetization.guild_token_grants p where p.application_id=app and p.entitlement_id=entitlement order by p.id for update loop
      -- Discord does not identify historical refunded billing cycles. Reverse
      -- the current billing period if delivered; expire unused older allocations.
      if e.deleted and g.period_start=subscription.current_period_start then
        deduction:=g.quantity-g.revoked_quantity;
        update monetization.guild_token_grants set remaining=0,revoked_quantity=monetization.guild_token_grants.quantity,reversed=true where id=g.id;
      else
        deduction:=g.remaining;
        update monetization.guild_token_grants set remaining=0,revoked_quantity=revoked_quantity+g.remaining where id=g.id;
      end if;
      update public.guilds set token_limit=token_limit-deduction where id=f.target_id;
    end loop;
    update monetization.purchase_features p set removed_at=coalesce(p.removed_at,now()) where p.application_id=app and p.entitlement_id=entitlement;
    update monetization.purchase_deliveries p set desired_state='removed',applied_state='removed',processing_status='succeeded',removed_at=coalesce(p.removed_at,now()),
      attempt_count=p.attempt_count+1,last_error=null,next_attempt_at=null where p.application_id=app and p.entitlement_id=entitlement returning * into f;
  else
    grant_id:=monetization.add_plan_allowance(app,entitlement,null,f.target_id,
      subscription.current_period_start,subscription.current_period_end,quantity,rollover);
    insert into monetization.purchase_features(application_id,entitlement_id,feature,target_type,target_id)
      select app,entitlement,value,'guild',f.target_id from jsonb_array_elements_text(features)
      on conflict(application_id,entitlement_id,feature) do nothing;
    update monetization.purchase_deliveries p set applied_state='granted',processing_status='succeeded',granted_at=coalesce(p.granted_at,now()),
      grant_result=jsonb_build_object('quantity',quantity,'features',features,'period_start',subscription.current_period_start,'period_end',subscription.current_period_end),
      attempt_count=p.attempt_count+case when grant_id is null then 0 else 1 end,last_error=null,next_attempt_at=null
      where p.application_id=app and p.entitlement_id=entitlement returning * into f;
  end if;
  perform monetization.refresh_guild_tokens(f.target_id);
  return to_jsonb(f);
end $$;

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
    if candidate is null or candidate not in ('starterGuild','basicGuild','plusGuild') then raise exception 'Unknown plan policy'; end if;
    if selected_policy='freeGuild' or array_position(array['starterGuild','basicGuild','plusGuild'],candidate)
      > array_position(array['starterGuild','basicGuild','plusGuild'],selected_policy) then selected_policy:=candidate; end if;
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

create function public.monetization_grant_manual_plan(app text,guild text,actor text,operation text,settings jsonb) returns jsonb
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
  if settings->>'policy_name' is null or settings->>'policy_name' not in ('starterGuild','basicGuild','plusGuild') then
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

revoke all on function monetization.add_plan_allowance(text,text,bigint,text,timestamptz,timestamptz,integer,integer),
  public.monetization_grant_manual_plan(text,text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.monetization_grant_manual_plan(text,text,text,text,jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
