// POST /api/dev/spg-demo/<session> (choice=success|failure|cancel) — the pretend Sonali Payment
// Gateway page's buttons (development only, see src/server/admission/spg-demo.ts): sends the
// "payer" back to our return address as SPG would.
import { NextResponse, type NextRequest } from "next/server";
import { answerDemoSpg } from "@/server/admission/spg-demo";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV === "production") return new NextResponse("Not found", { status: 404 });
  const { id } = await params;
  const choice = String((await request.formData()).get("choice") ?? "");
  if (choice !== "success" && choice !== "failure" && choice !== "cancel") return new NextResponse("Bad request", { status: 400 });
  const back = answerDemoSpg(id, choice);
  if (!back) return new NextResponse("This demo payment is over (or the dev server restarted). Start the payment again.", { status: 410 });
  return NextResponse.redirect(back, 303);
}
