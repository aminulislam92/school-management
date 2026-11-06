// Reading a provider's delivery report (T5.5). Pure: no database, so it has tests.
// Bangladeshi bulk-SMS companies call a "DLR callback" address when the operator tells them
// what happened to a message — but each in its own shape: GET ?msgid=…&status=DELIVRD, a form
// POST, JSON, or a JSON list of many. So this reads every common shape:
//   fields   query string + form body + JSON body (an object, a list, or a list under
//            data / reports / results / dlr), one report per object
//   id       message_id, messageId, msgid, msg_id, sms_id, smsId, smsid, id, request_id, …
//            (the same id the "send" reply gave us, see providers/generic-http.ts)
//   status   status, dlr_status, delivery_status, state, stat, …
//            DELIVRD / delivered / success / 1        → DELIVERED
//            UNDELIV / failed / rejected / expired / 2 / 16 … → FAILED
//            anything else (submitted, pending, ACCEPTD) → PENDING (nothing to do yet)
export type DeliveryState = "DELIVERED" | "FAILED" | "PENDING";
export type DeliveryReport = { externalId: string; state: DeliveryState; detail: string };

const ID_KEYS = ["message_id", "messageid", "msgid", "msg_id", "sms_id", "smsid", "sms_shoot_id", "request_id", "requestid", "csms_id", "id"];
const STATUS_KEYS = ["dlr_status", "delivery_status", "deliverystatus", "dlrstatus", "status", "state", "stat", "dlr"];
const LIST_KEYS = ["data", "reports", "results", "dlr", "messages"];

const DELIVERED = new Set(["delivrd", "delivered", "delivery_success", "success", "successful", "1", "dlvrd", "deliver"]);
const FAILED = new Set(["undeliv", "undelivered", "failed", "fail", "failure", "rejectd", "rejected", "expired", "deleted", "unknown_subscriber", "invalid", "blocked", "dnd", "2", "16", "error"]);

/** A flat map with lower-case keys; only strings and numbers. */
const flat = (o: Record<string, unknown>) => {
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) if (typeof v === "string" || typeof v === "number") r[k.toLowerCase()] = String(v).trim();
  return r;
};

export function deliveryState(raw: string): DeliveryState {
  const s = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (DELIVERED.has(s)) return "DELIVERED";
  if (FAILED.has(s) || ["undeliv", "fail", "reject", "expire"].some((w) => s.includes(w))) return "FAILED";
  return "PENDING";
}

function one(fields: Record<string, string>): DeliveryReport | null {
  const id = ID_KEYS.map((k) => fields[k]).find((v) => v);
  const status = STATUS_KEYS.map((k) => fields[k]).find((v) => v);
  if (!id || !status || id.length > 100) return null;
  const extra = fields.error ?? fields.reason ?? fields.err ?? fields.description ?? "";
  return { externalId: id, state: deliveryState(status), detail: `${status}${extra ? ` (${extra})` : ""}`.slice(0, 200) };
}

/**
 * Every report in one call. `query` = the URL's search params, `body` = the raw body,
 * `contentType` = its Content-Type header.
 */
export function readDeliveryReports(query: URLSearchParams, body: string, contentType: string | null): DeliveryReport[] {
  const objects: Record<string, unknown>[] = [];
  const q = Object.fromEntries([...query.entries()].filter(([k]) => k !== "token"));
  const text = body.trim();
  if (text) {
    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        const j: unknown = JSON.parse(text);
        const list = Array.isArray(j) ? j : LIST_KEYS.map((k) => (j as Record<string, unknown>)[k]).find(Array.isArray) ?? [j];
        for (const x of list as unknown[]) if (x && typeof x === "object") objects.push({ ...q, ...(x as Record<string, unknown>) });
      } catch {
        /* not JSON after all */
      }
    } else if (!contentType || contentType.includes("x-www-form-urlencoded") || contentType.includes("text/plain")) {
      objects.push({ ...q, ...Object.fromEntries(new URLSearchParams(text)) });
    }
  }
  if (objects.length === 0) objects.push(q);
  const seen = new Set<string>();
  return objects
    .map((o) => one(flat(o)))
    .filter((r): r is DeliveryReport => !!r && !seen.has(r.externalId) && !!seen.add(r.externalId))
    .slice(0, 1000);
}
