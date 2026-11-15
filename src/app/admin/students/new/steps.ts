// The admission form's steps, and which step each box is on (to open the step with an error).
export const STEPS = ["enrollment", "student", "parents", "address", "preview"] as const;
export const PREVIEW = STEPS.length - 1;

export function stepOfField(name: string): number {
  if (name.startsWith("enrollment.")) return 0;
  if (/^student\.(father|mother)/.test(name) || /^(guardianWho|guardians|other\.|extra\.)/.test(name)) return 2;
  if (/^student\.(present|permanent|sameAddress)/.test(name)) return 3;
  if (name.startsWith("student.") || name === "photo") return 1;
  return PREVIEW; // "form" and anything else: shown on the preview, next to "admit"
}
