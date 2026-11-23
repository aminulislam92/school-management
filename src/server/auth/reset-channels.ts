// Which way a password reset code is sent, in order (no database, tested): what the person typed
// comes first — an email address → email, then SMS; a mobile number or Student ID → SMS, then
// email. SMS only for a school's user with a phone (the school pays); email only when the
// account has one and email is set up (.env SMTP_*).
export type ResetChannel = "email" | "sms";

export function resetChannels(via: "email" | "phone" | "username", to: { schoolId: number | null; email: string | null; phone: string | null }, emailOn: boolean): ResetChannel[] {
  const canEmail = emailOn && Boolean(to.email);
  const canSms = to.schoolId !== null && Boolean(to.phone);
  const order: ResetChannel[] = via === "email" ? ["email", "sms"] : ["sms", "email"];
  return order.filter((c) => (c === "email" ? canEmail : canSms));
}
