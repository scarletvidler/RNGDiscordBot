alter table public.guild_tts_settings
  add column t_prefix_enabled boolean not null default false;
