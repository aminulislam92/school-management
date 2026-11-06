// Which child the portal shows (T5.13). Pure, so it has tests.
// The remembered choice (a cookie) counts only if it is still one of the user's own children:
// a cookie can be edited, so it can never open another family's child.
export function pickChild<T extends { studentId: number }>(children: readonly T[], remembered: string | undefined): T | null {
  if (children.length === 0) return null;
  const id = Number(remembered);
  return children.find((c) => c.studentId === id) ?? children[0];
}
