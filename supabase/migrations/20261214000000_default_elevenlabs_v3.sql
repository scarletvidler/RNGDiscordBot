-- Keep existing servers' saved models, including explicit Flash selections.
alter table public.guild_tts_settings
  alter column tts_model set default 'elevenlabs:eleven_v3';
