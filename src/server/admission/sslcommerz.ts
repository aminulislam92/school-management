// The school's own SSLCommerz store (T6.10): start a payment session, and ask the Order
// Validation API whether a payment really went through. The money goes straight to the
// school's store; we never hold it. `fetcher` is swapped in tests (the container can't reach
// SSLCommerz). Docs: https://sandbox-gw.sslcommerz.com/docs (v4).
import "server-only";
import { gatewayBase } from "./pay-schema";

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
export type Store = { storeId: string; storePass: string; sandbox: boolean };

export type SessionInput = {
  tranId: string;
  amount: string; // "500.00"
  product: string; // "ভর্তি আবেদন ফি 2027-0012"
  urls: { success: string; fail: string; cancel: string; ipn: string };
  customer: { name: string; phone: string; email: string; address: string };
};

/** Start a session: the page to send the parent to, or why not. */
export async function startSession(store: Store, s: SessionInput, fetcher: Fetcher = fetch): Promise<{ ok: true; url: string } | { ok: false; reason: string }> {
  const body = new URLSearchParams({
    store_id: store.storeId,
    store_passwd: store.storePass,
    total_amount: s.amount,
    currency: "BDT",
    tran_id: s.tranId,
    success_url: s.urls.success,
    fail_url: s.urls.fail,
    cancel_url: s.urls.cancel,
    ipn_url: s.urls.ipn,
    product_name: s.product.slice(0, 250),
    product_category: "Education",
    product_profile: "non-physical-goods",
    shipping_method: "NO",
    num_of_item: "1",
    emi_option: "0",
    cus_name: s.customer.name.slice(0, 50),
    cus_email: s.customer.email,
    cus_add1: s.customer.address.slice(0, 50),
    cus_city: "Bangladesh",
    cus_postcode: "0000",
    cus_country: "Bangladesh",
    cus_phone: s.customer.phone,
  });
  try {
    const res = await fetcher(`${gatewayBase(store.sandbox)}/gwprocess/v4/api.php`, { method: "POST", body, signal: AbortSignal.timeout(20_000) });
    const json = (await res.json()) as Record<string, unknown>;
    if (json.status === "SUCCESS" && typeof json.GatewayPageURL === "string" && json.GatewayPageURL.startsWith("https://")) return { ok: true, url: json.GatewayPageURL };
    return { ok: false, reason: String(json.failedreason ?? `status ${res.status}`).slice(0, 200) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message.slice(0, 200) : "network" };
  }
}

/** The Order Validation API's answer for a val_id (null when it couldn't be asked). */
export async function validatePayment(store: Store, valId: string, fetcher: Fetcher = fetch): Promise<Record<string, unknown> | null> {
  const q = new URLSearchParams({ val_id: valId, store_id: store.storeId, store_passwd: store.storePass, v: "1", format: "json" });
  try {
    const res = await fetcher(`${gatewayBase(store.sandbox)}/validator/api/validationserverAPI.php?${q}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}
