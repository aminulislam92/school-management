// GET /api/geo/123 — one upazila's unions and post offices, for the address picker
// (the parents' online application). Open: it is the country's public list, the same for
// every school, so browsers may keep it for a day.
import { postOfficesOf, unionsOf } from "@/server/geo/local";

export async function GET(_request: Request, { params }: { params: Promise<{ upazilaId: string }> }) {
  const { upazilaId } = await params;
  const id = /^\d{1,5}$/.test(upazilaId) ? Number(upazilaId) : 0;
  return Response.json(
    { unions: unionsOf(id).map((u) => [u.id, u.en, u.bn]), postOffices: postOfficesOf(id).map((p) => [p.name, p.code]) },
    { headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
