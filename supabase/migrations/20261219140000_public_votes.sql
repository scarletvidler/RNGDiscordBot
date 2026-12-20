begin;

create table public.votes (
  user_id text not null,
  guild_id text not null references public.guilds(id) on delete cascade,
  guild_name text not null,
  voted_at timestamptz not null,
  primary key (voted_at, guild_id, user_id)
);

-- Visible to database admins in the dashboard, not through the client API.
alter table public.votes enable row level security;
revoke all on public.votes from public, anon, authenticated, service_role;

-- Only a successful claim inserts a grant. period_start is Top.gg's vote time.
create function monetization.record_vote()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.votes (user_id, guild_id, guild_name, voted_at)
    select new.vote_user_id, g.id, g.name, new.period_start
    from public.guilds g where g.id = new.guild_id
    on conflict do nothing;
  return new;
end;
$$;

revoke all on function monetization.record_vote() from public, anon, authenticated, service_role;

create trigger record_vote
  after insert on monetization.guild_token_grants
  for each row when (new.vote_user_id is not null)
  execute function monetization.record_vote();

-- Existing claims use the guild name available at migration time.
insert into public.votes (user_id, guild_id, guild_name, voted_at)
  select t.vote_user_id, g.id, g.name, t.period_start
  from monetization.guild_token_grants t
  join public.guilds g on g.id = t.guild_id
  where t.vote_user_id is not null
  on conflict do nothing;

commit;
