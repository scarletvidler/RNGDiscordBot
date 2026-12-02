export const subscriptionPlans = {
  liteGuild: {
    quantity: 4_000,
    rollover_months: 0,
    features: ["higher_voice_modules"],
  },
  starterGuild: {
    quantity: 20_000,
    rollover_months: 0,
    features: ["higher_voice_modules"],
  },
  basicGuild: {
    quantity: 50_000,
    rollover_months: 1,
    features: ["higher_voice_modules", "emotion_tags", "voice_selection"],
  },
  plusGuild: {
    quantity: 100_000,
    rollover_months: 1,
    features: ["emotion_tags", "voice_selection", "higher_voice_modules"],
  },
};
