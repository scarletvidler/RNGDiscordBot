begin;

create function public.monetization_revoke_manual_plan(app text,guild text) returns void
language plpgsql security definer set search_path='' as $$
declare grant_row monetization.manual_plan_grants;
begin
  perform monetization.assert_application(app);
  if guild is null or guild !~ '^[0-9]{1,20}$' then
    raise exception 'Invalid manual subscription guild';
  end if;
  perform 1 from public.guilds g where g.id=guild for update;
  if not found then raise exception 'Manual subscription guild not found'; end if;

  select * into grant_row from monetization.manual_plan_grants m
    where m.application_id=app and m.guild_id=guild and m.revoked_at is null
      and m.starts_at<=now() and m.ends_at>now()
    order by m.starts_at desc limit 1 for update;
  if not found then raise exception 'No active manual subscription found'; end if;

  update monetization.manual_plan_grants set revoked_at=now() where id=grant_row.id;
  update monetization.guild_token_grants t
    set revoked_quantity=revoked_quantity+remaining, remaining=0
    where t.application_id=app and t.manual_plan_grant_id=grant_row.id and t.remaining>0;
  perform monetization.refresh_guild_tokens(guild);
  perform monetization.refresh_guild_policy(app,guild);
end $$;

revoke all on function public.monetization_revoke_manual_plan(text,text) from public,anon,authenticated,service_role;
grant execute on function public.monetization_revoke_manual_plan(text,text) to service_role;

notify pgrst, 'reload schema';
commit;
