// GET /api/pdf/marksheets/24            — every student of a result batch, one page each
// GET /api/pdf/marksheets/24?section=12 — one section
// A class teacher gets only their own section's students.
import { marksheetPdf } from "@/server/results/marksheet-pdf";

export async function GET(request: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const id = Number((await params).batchId);
  const section = Number(new URL(request.url).searchParams.get("section"));
  return marksheetPdf(Number.isInteger(id) && id > 0 ? { batchId: id, sectionId: Number.isInteger(section) && section > 0 ? section : undefined } : null);
}
