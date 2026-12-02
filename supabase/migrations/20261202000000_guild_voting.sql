begin;

-- A verified member vote unlocks this guild; individual historical votes do not.
alter table public.guilds add column last_tts_vote_at timestamptz;

commit;
