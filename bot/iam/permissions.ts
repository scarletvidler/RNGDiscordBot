import type {
  Guild,
  VoiceModule,
  VoiceModuleId,
  Permission,
} from "./objects.ts";

export function allow(permission: Permission, ...moduleIds: VoiceModuleId[]) {
  return { permission, moduleIds };
}

export function limit(permission: "maxCharacters", value: number) {
  return { permission, value };
}

export function can<T>(subject: T, check: (subject: T) => boolean) {
  return check(subject);
}

export function useModule(moduleId: VoiceModuleId) {
  return (guild: Guild) =>
    guild.policy.some(
      (grant) =>
        grant.permission === "modules" && grant.moduleIds.includes(moduleId),
    );
}

export function isIntegrated(module: VoiceModule) {
  return module.integrated === true;
}

export function useEmotionTags(subject: Guild | VoiceModule) {
  if ("policy" in subject) {
    return subject.policy.some((grant) => grant.permission === "emotionTags");
  }
  return (
    subject.attributes.emotionTags === "brackets" ||
    subject.attributes.emotionTags === "parentheses"
  );
}

export function selectVoice(guild: Guild) {
  return guild.policy.some((grant) => grant.permission === "voiceSelection");
}

export function useTextLength(length: number) {
  return (guild: Guild) => {
    const limits = guild.policy.filter(
      (rule) => rule.permission === "maxCharacters",
    );
    if (limits.length !== 1) return false;
    const maximum = limits[0].value;
    return (
      Number.isSafeInteger(maximum) &&
      maximum > 0 &&
      Number.isSafeInteger(length) &&
      length >= 0 &&
      length <= maximum
    );
  };
}
