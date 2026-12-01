begin;

-- Standard price: USD 50 per million UTF-8 bytes; temporary promotions are excluded.
-- https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits
-- Lerche's reference is 10,000 tokens per USD 1.82, giving 50 / 182 tokens per byte.
insert into monetization.token_rates
  (provider, model, unit, tokens_numerator, tokens_denominator, estimate_units_per_character)
values
  ('fish', 'drama-3', 'utf8_bytes', 50, 182, 1)
on conflict (provider, model) do nothing;

commit;
