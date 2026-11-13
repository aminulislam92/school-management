// POST /api/dev/bkash-demo/<paymentID> (choice=success|failure|cancel) — the pretend bKash page's
// buttons (development only, see src/server/admission/bkash-demo.ts): sends the "parent" back to
// our callback exactly as bKash would.
import { NextResponse, type NextRequest } from "next/server";
import { answerDemoPayment } from "@/server/admission/bkash-demo";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV === "production") return new NextResponse("Not found", { status: 404 });
  const { id } = await params;
  const choice = String((await request.formData()).get("choice") ?? "");
  if (choice !== "success" && choice !== "failure" && choice !== "cancel") return new NextResponse("Bad request", { status: 400 });
  const back = answerDemoPayment(id, choice);
  if (!back) return new NextResponse("This demo payment is over (or the dev server restarted). Start the payment again.", { status: 410 });
  return NextResponse.redirect(back, 303);
}
