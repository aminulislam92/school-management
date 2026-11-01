// One way to write the audit log ("who changed what, when, from what").
//
//   await audit(tx, { schoolId, userId, action: "UPDATE", entity: "Student", entityId: id, before, after });
//
// With both `before` and `after`, only the fields that really changed are kept, and
// nothing is written when nothing changed (returns false). Pass the transaction client
// (`tx`) so the log is saved together with the change — or not at all.
import "server-only";
import type { Prisma } from "@prisma/client";
import { changedFields, plain } from "@/server/services/audit-diff";

type AuditClient = { auditLog: { create(args: { data: Prisma.AuditLogUncheckedCreateInput }): Promise<unknown> } };

export type AuditEntry = {
  schoolId: number | null;
  userId: number | null;
  action: string; // "CREATE", "UPDATE", "DELETE", "ADMIT", "VOID", "WAIVE" ...
  entity: string; // "Student", "Payment" ...
  entityId: string | number;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
};

const snapshot = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v)]));

export async function audit(client: AuditClient, e: AuditEntry): Promise<boolean> {
  let before = e.before && snapshot(e.before);
  let after = e.after && snapshot(e.after);
  if (e.before && e.after) {
    const diff = changedFields(e.before, e.after);
    if (!diff) return false;
    ({ before, after } = diff);
  }
  await client.auditLog.create({
    data: {
      schoolId: e.schoolId,
      userId: e.userId,
      action: e.action,
      entity: e.entity,
      entityId: String(e.entityId),
      before: before as Prisma.InputJsonValue | undefined,
      after: after as Prisma.InputJsonValue | undefined,
    },
  });
  return true;
}
