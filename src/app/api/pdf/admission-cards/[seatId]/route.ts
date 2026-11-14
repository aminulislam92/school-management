// GET /api/pdf/admission-cards/5 — the admission test's admit cards of one class (seat): every
// accepted child with a test roll, by roll, two per A4 page. The admission office only.
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { admissionCardsResponse } from "@/server/admission/admission-card-pdf";
import { examCardData } from "@/server/admission/admission-exam";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ seatId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "admission.manage")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "admission"); // the school's plan (T6.6)
  if (off) return off;
  const seatId = Number((await params).seatId);
  if (!Number.isInteger(seatId) || seatId <= 0) return plain("Not found", 404);
  const sdb = forSchool(school.id); // another school's class simply gives no cards
  const data = await examCardData(sdb, seatId);
  if (!data) return plain("No admit cards: set the test's date and give the rolls first.", 404);
  await audit(sdb, { schoolId: school.id, userId: user.id, action: "PRINT", entity: "AdmissionCard", entityId: `seat:${seatId}`, after: { cards: data.cards.length } });
  return admissionCardsResponse(data, `admission-admit-cards-${seatId}`);
}
