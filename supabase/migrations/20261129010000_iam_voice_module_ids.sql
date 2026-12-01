begin;

create temporary table iam_voice_module_ids (
  old_id text primary key,
  module_id text not null
) on commit drop;

insert into iam_voice_module_ids values
  ('eleven_v3', 'elevenlabs:eleven_v3'),
  ('eleven_flash_v2_5', 'elevenlabs:eleven_flash_v2_5'),
  ('Fish: s2.1-pro', 'fish:s2.1-pro');

update public.guild_tts_settings settings
set tts_model = ids.module_id
from iam_voice_module_ids ids
where settings.tts_model = ids.old_id;

update public.guild_voices voices
set voice_provider = ids.module_id
from iam_voice_module_ids ids
where voices.voice_provider = ids.old_id;

-- Do not silently replace unknown models or discard saved voice selections.
do $$
declare
  known_ids text[] := array[
    'elevenlabs:eleven_flash_v2_5', 'elevenlabs:eleven_v3',
    'elevenlabs:eleven_v4', 'elevenlabs:eleven_v4_turbo',
    'elevenlabs:eleven_v3_conversational', 'fish:drama-3',
    'fish:s3-pro', 'fish:s2.1-pro', 'fish:s2.1-pro-free'
  ];
begin
  if exists (
    select 1 from public.guild_tts_settings
    where tts_model is null or not (tts_model = any(known_ids))
  ) or exists (
    select 1 from public.guild_voices
    where voice_provider is null or not (voice_provider = any(known_ids))
  ) then
    raise exception 'Unknown voice module IDs remain. Inspect guild_tts_settings.tts_model and guild_voices.voice_provider before retrying.';
  end if;
end $$;

alter table public.guild_tts_settings
  alter column tts_model set default 'elevenlabs:eleven_flash_v2_5';

alter table public.guild_voices
  alter column voice_provider set default 'elevenlabs:eleven_v3';

commit;
