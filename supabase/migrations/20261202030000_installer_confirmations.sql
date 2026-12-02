begin;

alter table public.guild_tts_settings
  add column confirmed_18_plus_only boolean not null default false,
  add column updates_channel_id text;

comment on column public.guild_tts_settings.confirmed_18_plus_only is
  'Administrator confirmed that only users aged 18 or over will use Lerche; not independent age verification.';

commit;
