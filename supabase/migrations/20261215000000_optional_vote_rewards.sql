begin;

-- A vote is a non-expiring top-up with no purchase or subscription attached.
-- period_start identifies the vote. created_at determines the earning month.
alter table monetization.guild_token_grants
  add column vote_user_id text,
  drop constraint guild_token_grants_source,
  add constraint guild_token_grants_source check (
    num_nonnulls(entitlement_id,manual_plan_grant_id,vote_user_id)=1
    and (manual_plan_grant_id is null or kind='plan')
    and (vote_user_id is null or (kind='topup' and vote_user_id ~ '^[0-9]{1,20}$'))
  );

create unique index guild_token_grants_vote
  on monetization.guild_token_grants(application_id,vote_user_id,period_start)
  where vote_user_id is not null;
create index guild_token_grants_vote_month
  on monetization.guild_token_grants(guild_id,created_at)
  where vote_user_id is not null;

create or replace function monetization.token_grant_is_active(grant_id bigint) returns boolean
language sql security definer set search_path='' as $$
  select coalesce((select not g.reversed and (g.expires_at is null or g.expires_at>now()) and
    case when g.vote_user_id is not null then true
    when g.manual_plan_grant_id is not null then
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

create function public.monetization_vote_earnings(guild text) returns integer
language sql security definer set search_path='' set timezone='UTC' as $$
  select coalesce(sum(g.quantity),0)::integer
  from monetization.guild_token_grants g
  where g.guild_id=guild and g.vote_user_id is not null
    and g.created_at >= date_trunc('month',now())
    and g.created_at < date_trunc('month',now()) + interval '1 month';
$$;

create function public.monetization_claim_vote(
  app text, guild text, voter text, voted_at timestamptz, expires_at timestamptz, monthly_cap integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  reward constant integer := 100;
  status text;
begin
  perform monetization.assert_application(app);
  if voter is null or voter !~ '^[0-9]{1,20}$'
    or voted_at is null or expires_at is null or not isfinite(voted_at) or not isfinite(expires_at)
    or voted_at > now() or expires_at <= now()
    or monthly_cap is null or monthly_cap < 0 then
    raise exception 'Invalid or expired vote';
  end if;

  -- Lock the guild before checking its monthly earnings, even for different voters.
  perform monetization.refresh_guild_tokens(guild);
  if exists(select from public.guilds where id=guild and is_banned) then
    raise exception 'Guild is banned';
  end if;
  if public.monetization_vote_earnings(guild) + reward > monthly_cap then
    status := 'full';
  else
    insert into monetization.guild_token_grants
      (application_id,guild_id,vote_user_id,kind,period_start,quantity,remaining)
      values(app,guild,voter,'topup',voted_at,reward,reward)
      on conflict (application_id,vote_user_id,period_start) where vote_user_id is not null do nothing;
    if found then
      update public.guilds set token_limit=token_limit+reward where id=guild;
      perform monetization.refresh_guild_tokens(guild);
      status := 'credited';
    else
      status := 'claimed';
    end if;
  end if;
  return jsonb_build_object('status',status,'state',monetization.guild_token_state(guild));
end $$;

revoke all on function public.monetization_vote_earnings(text),
  public.monetization_claim_vote(text,text,text,timestamptz,timestamptz,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.monetization_vote_earnings(text),
  public.monetization_claim_vote(text,text,text,timestamptz,timestamptz,integer)
  to service_role;

commit;
