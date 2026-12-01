begin;

-- Use the same billed-credit conversion as the existing ElevenLabs models.
insert into monetization.token_rates
  (provider, model, unit, tokens_numerator, tokens_denominator, estimate_units_per_character)
values
  ('elevenlabs', 'eleven_v4', 'provider_credits', 1, 1, 1)
on conflict (provider, model) do nothing;

commit;
