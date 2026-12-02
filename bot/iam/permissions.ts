import type {
  IAM_Guild,
  IAM_Voice_Modules,
  IAM_Voice_Module_Id,
  IAM_Permission,
} from "./objects.ts";

export function allow(
  permission: IAM_Permission,
  ...moduleIds: IAM_Voice_Module_Id[]
) {
  return { permission, moduleIds };
}

export function limit<T extends "maxCharacters" | "voteIntervalHours">(
  permission: T,
  value: number | null,
) {
  return { permission, value };
}

export function can<T>(subject: T, check: (subject: T) => boolean) {
  return check(subject);
}

export function useModule(moduleId: IAM_Voice_Module_Id) {
  return (guild: IAM_Guild) =>
    guild.policy.some(
      (grant) =>
        grant.permission === "modules" && grant.moduleIds.includes(moduleId),
    );
}

export function isIntegrated(module: IAM_Voice_Modules) {
  return module.integrated === true;
}

export function useEmotionTags(subject: IAM_Guild | IAM_Voice_Modules) {
  if ("policy" in subject) {
    return subject.policy.some((grant) => grant.permission === "emotionTags");
  }
  return (
    subject.attributes.emotionTags === "brackets" ||
    subject.attributes.emotionTags === "parentheses"
  );
}

export function selectVoice(guild: IAM_Guild) {
  return guild.policy.some((grant) => grant.permission === "voiceSelection");
}

export function useTextLength(length: number) {
  return (guild: IAM_Guild) => {
    const limits = guild.policy.filter(
      (rule) => rule.permission === "maxCharacters",
    );
    if (limits.length !== 1) return false;
    const maximum = limits[0].value;
    return (
      Number.isSafeInteger(length) &&
      length >= 0 &&
      (maximum === null ||
        (Number.isSafeInteger(maximum) && maximum > 0 && length <= maximum))
    );
  };
}
