import { redirect } from "next/navigation";

// The payment settings moved to /admin/settings/payments (they serve fees in the portal too).
export default function OldPaymentSettings() {
  redirect("/admin/settings/payments");
}
