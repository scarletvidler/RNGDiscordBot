-- Existing grants retain their original quantity and still count towards the monthly cap.
create or replace function public.monetization_claim_vote(
  app text, guild text, voter text, voted_at timestamptz, expires_at timestamptz, monthly_cap integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  reward constant integer := 200;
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
