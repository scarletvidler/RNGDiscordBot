begin;

-- Discord can deliver the subscription and its entitlements concurrently.
-- Take the same locks as apply_entitlement, in a consistent order, so the
-- second writer sees the first one and links the purchase immediately.
create or replace function public.monetization_apply_subscription(r jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare eid text;
begin
  perform monetization.assert_application(r->>'applicationId');
  for eid in select distinct value from jsonb_array_elements_text(r->'entitlementIds') order by value loop
    perform pg_advisory_xact_lock(hashtextextended((r->>'applicationId')||':entitlement:'||eid,0));
  end loop;
  perform monetization.apply_subscription(r);
end $$;

-- Keep historical links for refunds. Only current items can renew or set
-- guild access when Discord reports a tier switch before the old end event.
do $$
declare
  grant_fn text := pg_get_functiondef('monetization.apply_plan_action(text,text,boolean)'::regprocedure);
  policy_fn text := pg_get_functiondef('monetization.refresh_guild_policy(text,text)'::regprocedure);
  link text := 's.id=e.subscription_id';
  current_item text := 'e.id=any(s.entitlement_ids) and exists (
    select from monetization.discord_subscription_skus item
    where item.application_id=s.application_id and item.subscription_id=s.id
      and item.sku_id=e.sku_id and item.is_current)';
begin
  if array_length(string_to_array(grant_fn,link),1) <> 2
    or array_length(string_to_array(policy_fn,link),1) <> 3 then
    raise exception 'Unexpected subscription joins in plan functions';
  end if;
  execute replace(grant_fn,link,link||' and (removing or ('||current_item||'))');
  execute replace(policy_fn,link,link||' and '||current_item);
end $$;

commit;
