// GET /portal/payments/12/pdf (?size=thermal) — one's own child's receipt (T5.16). Otherwise 404.
import { receiptPdf } from "@/server/fees/receipt-pdf";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return receiptPdf(request, (await params).id, "portal");
}
