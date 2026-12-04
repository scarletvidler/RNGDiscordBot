begin;

alter table public.guild_tts_settings
  add column tts_channel_ids text[] default '{}';

update public.guild_tts_settings
set tts_channel_ids = case
  when tts_channel_id is not null then array[tts_channel_id]
  else null
end;

comment on column public.guild_tts_settings.tts_channel_ids is
  'Discord text or voice channels whose messages trigger TTS. An empty array listens nowhere; null preserves older name-only channel settings until configured.';

commit;
