-- New packages apply to future allowances; existing balances and usage stay intact.
begin;

alter table public.guilds alter column token_limit set default 6000;
alter table monetization.guild_plan_state
  drop constraint guild_plan_state_paused_free_tokens_check,
  add constraint guild_plan_state_paused_free_tokens_check check (paused_free_tokens between 0 and 6000);

update monetization.sku_features
set grant_settings=grant_settings || jsonb_build_object(
  'quantity',case grant_settings->>'policy_name' when 'starterGuild' then 20000 when 'basicGuild' then 50000 else 100000 end,
  'features',case when grant_settings->>'policy_name'='starterGuild' then '["higher_voice_modules"]'::jsonb
    when grant_settings->>'policy_name'='basicGuild' then '["higher_voice_modules","emotion_tags"]'::jsonb
    else '["emotion_tags","voice_selection","higher_voice_modules"]'::jsonb end)
where grant_action='grant_plan' and grant_settings->>'policy_name' in ('starterGuild','basicGuild','plusGuild');

create or replace function monetization.add_plan_allowance(app text,entitlement text,manual_id bigint,guild text,
  period_start_at timestamptz,period_end_at timestamptz,quantity integer,rollover integer) returns bigint
language plpgsql security definer set search_path='' as $$
declare state monetization.guild_plan_state; pause integer; expire_at timestamptz; grant_id bigint;
begin
  -- Both callers already hold the guild row and validate the source and settings.
  insert into monetization.guild_plan_state(guild_id) values(guild) on conflict do nothing;
  select * into strict state from monetization.guild_plan_state s where s.guild_id=guild for update;
  if not state.free_paused then
    select least(6000,greatest(g.token_limit::bigint-g.token_total_usage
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

create or replace function monetization.refund_token_allocations(guild text,allocations jsonb,used integer) returns void
language plpgsql security definer set search_path='' as $$
declare allocation jsonb; allocation_used integer; refund integer; left_to_use integer:=used; g monetization.guild_token_grants;
  plan_state monetization.guild_plan_state; pause integer;
begin
  for allocation in select value from jsonb_array_elements(allocations) loop
    allocation_used:=least(left_to_use,(allocation->>'quantity')::integer);
    left_to_use:=left_to_use-allocation_used;
    refund:=(allocation->>'quantity')::integer-allocation_used;
    if refund=0 then continue; end if;
    if allocation->>'grant_id' is null then
      -- A free-credit reservation may predate the first plan purchase. When it
      -- is released, keep that free remainder paused with the rest of its pool.
      select * into plan_state from monetization.guild_plan_state s where s.guild_id=guild for update;
      if found and plan_state.free_paused then
        pause:=least(refund,6000-plan_state.paused_free_tokens);
        update monetization.guild_plan_state set paused_free_tokens=paused_free_tokens+pause where guild_id=guild;
        update public.guilds set token_limit=token_limit-pause where id=guild;
      end if;
      continue;
    end if;
    select * into strict g from monetization.guild_token_grants p where p.id=(allocation->>'grant_id')::bigint and p.guild_id=guild for update;
    if monetization.token_grant_is_active(g.id) then
      update monetization.guild_token_grants set remaining=remaining+refund where id=g.id;
    elsif not g.reversed then
      update monetization.guild_token_grants set revoked_quantity=revoked_quantity+refund where id=g.id;
      update public.guilds set token_limit=token_limit-refund where id=guild;
    end if;
  end loop;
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
    -- A new billing period uses the current package; delivered allowances and
    -- the original purchase snapshot remain unchanged.
    if settings ? 'policy_name' and not exists(select from monetization.guild_token_grants prior_grant
      where prior_grant.application_id=app and prior_grant.entitlement_id=entitlement and prior_grant.period_start=subscription.current_period_start) then
      select coalesce((select c.grant_settings from monetization.sku_features c
        where c.application_id=app and c.sku_id=e.sku_id and c.enabled and c.effective_from<=now()
          and c.mode='while_active' and c.grant_action='grant_plan' and c.remove_action='remove_plan'
          and c.grant_settings->>'policy_name'=settings->>'policy_name'),settings) into settings;
    end if;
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
      grant_result=case when grant_id is null then p.grant_result else jsonb_build_object('quantity',quantity,'features',features,'period_start',subscription.current_period_start,'period_end',subscription.current_period_end) end,
      attempt_count=p.attempt_count+case when grant_id is null then 0 else 1 end,last_error=null,next_attempt_at=null
      where p.application_id=app and p.entitlement_id=entitlement returning * into f;
  end if;
  perform monetization.refresh_guild_tokens(f.target_id);
  return to_jsonb(f);
end $$;

commit;
