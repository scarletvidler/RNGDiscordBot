begin;

alter table monetization.sku_features add constraint sku_features_plan_policy check (
  grant_action<>'grant_plan' or not (grant_settings ? 'policy_name')
  or coalesce(grant_settings->>'policy_name' in ('starterGuild','basicGuild','plusGuild'),false)
);

create table monetization.guild_policies (
  application_id text not null check (application_id ~ '^[0-9]{1,20}$'),
  guild_id text not null references public.guilds(id) on delete cascade,
  policy_name text not null default 'freeGuild' check (policy_name in ('freeGuild','starterGuild','basicGuild','plusGuild')),
  expires_at timestamptz,
  primary key(application_id,guild_id)
);
alter table monetization.guild_policies enable row level security;
revoke all on monetization.guild_policies from public,anon,authenticated,service_role;

create function monetization.refresh_guild_policy(app text,guild text) returns jsonb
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

  update monetization.guild_policies p set policy_name=selected_policy,expires_at=expiry
    where p.application_id=app and p.guild_id=guild returning * into result;
  return to_jsonb(result);
end $$;

create function public.monetization_get_guild_policy(app text,guild text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform monetization.assert_application(app);
  if guild is null or guild !~ '^[0-9]{1,20}$' then raise exception 'Invalid guild ID'; end if;
  return monetization.refresh_guild_policy(app,guild);
end $$;

create function monetization.refresh_changed_guild_policy() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient record;
begin
  if tg_table_name='purchase_deliveries' then
    if new.target_type='guild' and exists(select from public.guilds where id=new.target_id) then
      perform monetization.refresh_guild_policy(new.application_id,new.target_id);
    end if;
  elsif tg_table_name='discord_entitlements' then
    for recipient in select f.application_id,f.target_id as guild_id from monetization.purchase_deliveries f
      join public.guilds g on g.id=f.target_id
      where f.application_id=new.application_id and f.entitlement_id=new.id and f.target_type='guild'
    loop perform monetization.refresh_guild_policy(recipient.application_id,recipient.guild_id); end loop;
  elsif tg_table_name='discord_purchases' then
    if new.type='subscription' then
      for recipient in select distinct f.application_id,f.target_id as guild_id from monetization.purchase_deliveries f
        join monetization.discord_entitlements e on (e.application_id,e.id)=(f.application_id,f.entitlement_id)
        join public.guilds g on g.id=f.target_id
        where e.application_id=new.application_id and e.subscription_id=new.id and f.target_type='guild'
        order by f.application_id,f.target_id
      loop perform monetization.refresh_guild_policy(recipient.application_id,recipient.guild_id); end loop;
    end if;
  end if;
  return new;
end $$;

-- Finish source updates before locking policy rows (subscription events also link entitlements).
create constraint trigger refresh_delivery_guild_policy after insert or update on monetization.purchase_deliveries
  deferrable initially deferred
  for each row execute function monetization.refresh_changed_guild_policy();
create constraint trigger refresh_entitlement_guild_policy after update on monetization.discord_entitlements
  deferrable initially deferred
  for each row execute function monetization.refresh_changed_guild_policy();
create constraint trigger refresh_subscription_guild_policy after update on monetization.discord_purchases
  deferrable initially deferred
  for each row execute function monetization.refresh_changed_guild_policy();

-- Existing guilds start free; only explicitly named new-system plans can upgrade.
insert into monetization.guild_policies(application_id,guild_id)
  select app.application_id,g.id from public.guilds g cross join (select distinct application_id from monetization.skus) app;
do $$ declare recipient record; begin
  for recipient in select distinct f.application_id,f.target_id as guild_id from monetization.purchase_deliveries f
    join public.guilds g on g.id=f.target_id
    where f.target_type='guild' and f.action_snapshot->>'grant_action'='grant_plan'
      and f.action_snapshot->'grant_settings' ? 'policy_name'
    order by f.application_id,f.target_id
  loop perform monetization.refresh_guild_policy(recipient.application_id,recipient.guild_id); end loop;
end $$;

revoke all on function monetization.refresh_guild_policy(text,text),monetization.refresh_changed_guild_policy(),
  public.monetization_get_guild_policy(text,text) from public,anon,authenticated,service_role;
grant execute on function public.monetization_get_guild_policy(text,text) to service_role;

notify pgrst, 'reload schema';
commit;
