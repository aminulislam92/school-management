// What the bell can say (T14.1), with no database (the bell and the settings import it). Each kind
// is a message under "notifications.kinds.<kind>" with its {params}; the group decides the
// section a person may switch off (T14.6). New kinds are added here as their events are wired
// (T14.3 staff, T14.4 portal).
export const NOTIFICATION_KINDS = {
  // staff
  "leave.requested": "work",
  "leave.decided": "own",
  "change.requested": "work",
  "change.decided": "own",
  "marks.requested": "work",
  "marks.decided": "own",
  "studentLeave.requested": "work",
  "admission.applied": "work",
  "fee.paidOnline": "money",
  "sms.lowCredit": "school",
  "subscription.ending": "school",
  "notice.published": "notice",
  // portal (guardians, students)
  "fee.due": "money",
  "fee.receipt": "money",
  "result.published": "result",
  "attendance.absent": "attendance",
  "studentLeave.decided": "own",
  // the platform (T6.15): the super admin changed a login of this school
  "platform.userChanged": "school",
  // T6.16: the platform answered a help request
  "help.replied": "school",
  // T15.3: class plans
  "lessonPlan.submitted": "work",
  "lessonPlan.reviewed": "own",
  "lessonPlan.week": "notice", // T15.4: families, the week's plans are out
  "homework.assigned": "notice", // T15.7: families, new homework
  // T16.6: the library (a child's or a staff member's own books and card)
  "library.dueSoon": "own",
  "library.late": "own",
  "library.cardEnding": "own",
  "transport.notice": "notice", // T17.4: a message to a route's families
  "transport.papers": "work", // T17.5: a vehicle's paper ends within 30 days / has ended
  "storage.alert": "school",
  "expense.pending": "work", // T21.4: an expense waits for approval
  "expense.decided": "own", // T21.4: your expense was approved / refused
  // T23.8 time attendance, to the admins
  "ta.staffMissing": "work", // staff of a shift not in 30 minutes after it started
  "ta.deviceOffline": "work", // a machine went silent during the school's day
  "ta.lateSummary": "work", // last month's late days, on the 1st–3rd
  "budget.alert": "work", // T21.5: an expense head reached 90% / passed its year's budget // T18.2: files reached 80% / 100% of the plan's storage
} as const;
export type NotificationKind = keyof typeof NOTIFICATION_KINDS;
export type NotificationGroup = (typeof NOTIFICATION_KINDS)[NotificationKind];
export const isNotificationKind = (k: string): k is NotificationKind => Object.hasOwn(NOTIFICATION_KINDS, k);

/** The groups a person may switch off (T14.6), per panel. "school" (SMS credit, the subscription) stays on. */
export const STAFF_GROUPS = ["work", "own", "money", "notice"] as const satisfies readonly NotificationGroup[];
export const PORTAL_GROUPS = ["attendance", "result", "money", "own", "notice"] as const satisfies readonly NotificationGroup[];
const ALL_GROUPS = new Set<string>(Object.values(NOTIFICATION_KINDS));

/** The stored `User.notificationsOff`: known groups only, anything else ignored. */
export function offGroups(stored: unknown): NotificationGroup[] {
  if (!Array.isArray(stored)) return [];
  return [...new Set(stored.filter((g): g is NotificationGroup => typeof g === "string" && ALL_GROUPS.has(g) && g !== "school"))];
}

/** Does this person still get this kind? */
export const wants = (stored: unknown, kind: NotificationKind) => !offGroups(stored).includes(NOTIFICATION_KINDS[kind]);

/**
 * Saving one panel's switches: the panel's groups not ticked are off, the other panel's choices
 * are kept (someone who is both staff and a guardian sets each on its own page).
 */
export function nextOff(stored: unknown, panel: readonly NotificationGroup[], on: readonly string[]): NotificationGroup[] {
  const kept = offGroups(stored).filter((g) => !panel.includes(g));
  return [...kept, ...panel.filter((g) => !on.includes(g))];
}

/** How long a notification is kept. */
export const KEEP_DAYS = 90;
/** The bell's list. */
export const BELL_SIZE = 10;
export const NOTIFICATION_PAGE = 30;
