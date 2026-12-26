// GET /results/marksheet/<code> on a school's website — the marksheet PDF of a result the
// website's search just found (src/server/results/marksheet-pdf.ts: publicMarksheetPdf).
// The signed code is the proof, for an hour; only while the website shows marks. Anything else: 404.
import { publicMarksheetPdf } from "@/server/results/marksheet-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  return publicMarksheetPdf((await params).code);
}
