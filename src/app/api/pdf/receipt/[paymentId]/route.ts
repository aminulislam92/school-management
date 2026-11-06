// GET /api/pdf/receipt/12            — A5 receipt (an ordinary printer)
// GET /api/pdf/receipt/12?size=thermal — 80 mm receipt-printer roll
// Staff who take payments (fee.collect). Guardians: /portal/payments/[id]/pdf (T5.16).
import { receiptPdf } from "@/server/fees/receipt-pdf";

export async function GET(request: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  return receiptPdf(request, (await params).paymentId);
}
