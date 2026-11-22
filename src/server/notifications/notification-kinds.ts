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
  "admission.trxid": "work",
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
  "routine.published": "notice",
} as const;
export type NotificationKind = keyof typeof NOTIFICATION_KINDS;
export type NotificationGroup = (typeof NOTIFICATION_KINDS)[NotificationKind];
export const isNotificationKind = (k: string): k is NotificationKind => Object.hasOwn(NOTIFICATION_KINDS, k);

/** How long a notification is kept. */
export const KEEP_DAYS = 90;
/** The bell's list. */
export const BELL_SIZE = 10;
export const NOTIFICATION_PAGE = 30;
