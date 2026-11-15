// Who sits the school's own exams: the studying students (ACTIVE enrollment, ACTIVE student)
// and the irregular board candidates (IRREGULAR enrollment, whatever the student's status —
// a past student stays GRADUATED), who sit only their own subjects (BoardCandidate).
import type { Prisma } from "@prisma/client";

export const SITTING_WHERE = {
  OR: [{ status: "ACTIVE", student: { status: "ACTIVE" } }, { status: "IRREGULAR" }],
} satisfies Prisma.EnrollmentWhereInput;

/** For the select of an enrollment: an irregular's subjects. */
export const ONLY_SELECT = { boardCandidate: { select: { allSubjects: true, subjects: { select: { subjectId: true } } } } } as const;

/** The subjects an irregular sits (two-paper subjects as their parent); null = the usual rules. */
export const onlySubjects = (e: { status?: string; boardCandidate: { allSubjects: boolean; subjects: { subjectId: number }[] } | null }) =>
  e.boardCandidate && !e.boardCandidate.allSubjects ? e.boardCandidate.subjects.map((s) => s.subjectId) : null;
