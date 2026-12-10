-- Retire transcript storage without breaking older bot versions during rollout.
-- Applying this migration permanently deletes historical chat-log rows.
begin;

delete from public.guild_chat_logs;

create function public.discard_retired_chat_log()
returns trigger language plpgsql set search_path = '' as $$
begin
  return null;
end;
$$;
revoke all on function public.discard_retired_chat_log()
  from public, anon, authenticated, service_role;
create trigger discard_retired_chat_log
  before insert or update on public.guild_chat_logs
  for each row execute function public.discard_retired_chat_log();

-- Preserve membership keys and game progress, but discard unused snapshots.
update public.guild_members
  set display_name = null, roles = '[]'::jsonb, joined_at = null;

-- Guild configuration and voice assignments are accessed by the trusted bot,
-- never by arbitrary signed-in Supabase users across all guilds.
alter table public.guild_voices enable row level security;
revoke all on public.guilds, public.guild_tts_settings,
  public.guild_command_settings, public.guild_voices, public.discord_users,
  public.guild_members, public.guild_chat_logs, public.user_pokemon
  from public, anon, authenticated;
grant select, insert, update, delete on public.guild_voices to service_role;

-- A support operator verifies the subject before executing this service-only
-- function. This deletes profile/settings data, not active purchase records.
create function public.privacy_delete_user_profile(subject text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if subject is null or subject !~ '^[0-9]{1,20}$' then
    raise exception 'A Discord user ID is required';
  end if;
  delete from public.guild_chat_logs where user_id = subject;
  delete from public.guild_voices where owner_type = 'user' and owner_id = subject;
  delete from public.discord_users where id = subject;
end;
$$;
revoke all on function public.privacy_delete_user_profile(text)
  from public, anon, authenticated, service_role;
grant execute on function public.privacy_delete_user_profile(text) to service_role;

notify pgrst, 'reload schema';
commit;
