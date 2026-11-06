// GET /portal/results/55/pdf — the marksheet PDF of one of the user's own children, once the
// result is visible (T5.15). Anything else: 404.
import { marksheetPdf } from "@/server/results/marksheet-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  return marksheetPdf(Number.isInteger(id) && id > 0 ? { resultId: id } : null, "portal");
}
