import { stripEmotionTags } from "./speechFeatures.ts";

export const blockedReply =
  "I'd rather not say that. Please reword your message. 🙂";

// Lowercase words only. The matcher also covers plurals and common substitutions.
const bannedWords = ["nigger", "nigga"];

const substitutions: Record<string, string> = {
  a: "[a4@]",
  e: "[e3]",
  g: "[g69]",
  i: "[i1!|]",
};

const patterns = bannedWords.map((word) =>
  [...word]
    .map((letter) => substitutions[letter] ?? letter)
    .join(String.raw`[^\p{L}\p{N}]*`),
);
const banned = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${patterns.join("|")})s?(?![\p{L}\p{N}])`,
  "u",
);

export function containsBannedWord(text: string): boolean {
  const normalized = text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}]/gu, "");
  return banned.test(normalized) || banned.test(stripEmotionTags(normalized));
}
