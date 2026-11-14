// GET /admission/a/<token>/admit-card — the parent's own admit card for the admission test (no
// login: the copy's secret link is the key, like the copy itself). Only once the office has
// set the test and given this child a roll.
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { admissionCardsResponse } from "@/server/admission/admission-card-pdf";
import { examCardData, examReady } from "@/server/admission/admission-exam";

const notFound = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const school = await getCurrentSchool();
  const { token } = await params;
  if (!school || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return notFound();
  const sdb = forSchool(school.id);
  const a = await sdb.admissionApplication.findUnique({
    where: { token },
    select: { id: true, seatId: true, status: true, examRoll: true, seat: { select: { selection: true, examAt: true } } },
  });
  if (!a || !examReady(a.seat, a)) return notFound();
  const data = await examCardData(sdb, a.seatId, a.id);
  if (!data) return notFound();
  return admissionCardsResponse(data, `admit-card-roll-${a.examRoll}`);
}
