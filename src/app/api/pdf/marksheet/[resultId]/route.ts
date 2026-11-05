// GET /api/pdf/marksheet/55 — one student's marksheet (A4). Staff who may review the result
// (admin, the class teacher of that section). "Draft" across it until the result is visible.
import { marksheetPdf } from "@/server/results/marksheet-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ resultId: string }> }) {
  const id = Number((await params).resultId);
  return marksheetPdf(Number.isInteger(id) && id > 0 ? { resultId: id } : null);
}
