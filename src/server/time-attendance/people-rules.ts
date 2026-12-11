// Who is who on the machines (T23.3), no database: PINs, the names and cards we send, the
// commands for them, what the machines tell us back (users, enrolled fingers/faces/palms), the
// difference between what a machine should have and what it was sent, and a card list's lines.

export const STAFF_PIN_FROM = 10001;
export const STUDENT_PIN_FROM = 200001;
export const NAME_MAX = 24; // a machine's name field

/** The next free PIN of a kind, after the ones already given (never used again). */
export function nextPin(used: readonly number[], kind: "staff" | "student"): number {
  const from = kind === "staff" ? STAFF_PIN_FROM : STUDENT_PIN_FROM;
  const top = kind === "staff" ? STUDENT_PIN_FROM - 1 : Number.MAX_SAFE_INTEGER;
  const mine = used.filter((p) => p >= from && p <= top);
  return mine.length ? Math.max(...mine) + 1 : from;
}

/** A name a machine can show: Latin letters, digits, spaces and . - ' only, at most 24. */
export function machineName(nameEn: string): string {
  const s = nameEn.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .'-]/g, " ").replace(/\s+/g, " ").trim();
  return (s || "-").slice(0, NAME_MAX).trim();
}

/** A card number as we keep it: digits only, 3 to 20 (leading zeros dropped); "" = none; null = not a card number. */
export function cleanCard(raw: string): string | null | "" {
  const s = raw.trim().replace(/[\s-]/g, "");
  if (!s) return "";
  if (!/^\d{3,20}$/.test(s)) return null;
  return s.replace(/^0+(?=\d)/, "");
}

export type MachineUser = { pin: number; name: string; cardNo: string | null };

/** "Add or change this person" for a machine (an ordinary user; enrolment stays on the machine). */
export const userCommand = (u: MachineUser) => `DATA UPDATE USERINFO PIN=${u.pin}\tName=${u.name}\tPri=0\tPasswd=\tCard=${u.cardNo ?? ""}\tGrp=1`;
export const deleteCommand = (pin: number) => `DATA DELETE USERINFO PIN=${pin}`;

/** What a machine should get: new or changed people, and people to take off. */
export function diffUsers(want: readonly MachineUser[], sent: readonly MachineUser[]): { put: MachineUser[]; remove: number[] } {
  const had = new Map(sent.map((s) => [s.pin, s]));
  const wanted = new Set(want.map((w) => w.pin));
  const put = want.filter((w) => {
    const s = had.get(w.pin);
    return !s || s.name !== w.name || (s.cardNo ?? null) !== (w.cardNo ?? null);
  });
  return { put, remove: sent.filter((s) => !wanted.has(s.pin)).map((s) => s.pin) };
}

export type MachineEvent = { kind: "user"; pin: number; cardNo: string | null } | { kind: "bio"; pin: number; what: "finger" | "face" | "palm" };

const fields = (line: string) => {
  const out = new Map<string, string>();
  for (const part of line.split(/\t/)) {
    const i = part.indexOf("=");
    if (i > 0) out.set(part.slice(0, i).trim().replace(/^\w+\s+/, "").toUpperCase(), part.slice(i + 1).trim());
  }
  return out;
};

/** Lines a machine uploads about people (OPERLOG, BIODATA …): who has which card, who enrolled what.
 *  "USER PIN=… Card=…", "FP PIN=…", "FACE PIN=…", "BIODATA Pin=… Type=…" (1 finger, 2/9 face, 8 palm). Others are skipped. */
export function parseMachineRecords(body: string): MachineEvent[] {
  const out: MachineEvent[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    const kind = /^(\w+)\s/.exec(line)?.[1]?.toUpperCase();
    if (!kind) continue;
    const f = fields(line);
    const pin = Number(f.get("PIN"));
    if (!Number.isInteger(pin) || pin <= 0) continue;
    if (kind === "USER") {
      const card = cleanCard(f.get("CARD") ?? "");
      out.push({ kind: "user", pin, cardNo: card ? card : null });
    } else if (kind === "FP") out.push({ kind: "bio", pin, what: "finger" });
    else if (kind === "FACE") out.push({ kind: "bio", pin, what: "face" });
    else if (kind === "BIODATA") {
      const type = Number(f.get("TYPE"));
      const what = type === 1 ? "finger" : type === 2 || type === 9 ? "face" : type === 8 ? "palm" : null;
      if (what) out.push({ kind: "bio", pin, what });
    }
  }
  return out;
}

/** A card list (the people list from Excel, filled in): the PIN and card columns, found by their
 *  headings (PIN; Card / কার্ড). Every line's problem is named; nothing is saved unless all are right. */
export function readCardSheet(cells: readonly (readonly string[])[]): { ok: true; rows: { line: number; pin: number; cardNo: string | null }[] } | { ok: false; error: "columns" | "empty" } | { ok: false; error: "lines"; lines: { line: number; why: "pin" | "card" | "twice" }[] } {
  const head = cells.findIndex((r) => r.some((c) => /^pin$/i.test(c.trim())));
  if (head < 0) return { ok: false, error: "columns" };
  const h = cells[head].map((c) => c.trim().toLowerCase());
  const pinCol = h.indexOf("pin");
  const cardCol = h.findIndex((c) => c === "card" || c === "কার্ড" || c === "card no" || c === "কার্ড নম্বর");
  if (cardCol < 0) return { ok: false, error: "columns" };
  const rows: { line: number; pin: number; cardNo: string | null }[] = [];
  const bad: { line: number; why: "pin" | "card" | "twice" }[] = [];
  const cards = new Map<string, number>();
  cells.slice(head + 1).forEach((r, i) => {
    const line = head + i + 2;
    const pinText = (r[pinCol] ?? "").trim();
    if (!pinText && !(r[cardCol] ?? "").trim()) return; // an empty line
    const pin = Number(pinText);
    if (!/^\d{1,9}$/.test(pinText) || pin <= 0) return void bad.push({ line, why: "pin" });
    const card = cleanCard(r[cardCol] ?? "");
    if (card === null) return void bad.push({ line, why: "card" });
    if (card && cards.has(card)) return void bad.push({ line, why: "twice" });
    if (card) cards.set(card, line);
    rows.push({ line, pin, cardNo: card || null });
  });
  if (bad.length) return { ok: false, error: "lines", lines: bad };
  if (!rows.length) return { ok: false, error: "empty" };
  return { ok: true, rows };
}

// ── T23.4: templates (a finger, face or palm enrolled on one machine, for the others) ──────

export type TemplateKind = "FP" | "FACE" | "BIODATA";
export type MachineTemplate = { pin: number; kind: TemplateKind; what: "finger" | "face" | "palm"; slotKey: string; fields: [string, string][]; tmp: string };
const TMP_MAX = 200_000;

/** The template lines a machine uploads, kept as they came (the fields in order, the version
 *  numbers too) so they go to the other machines unchanged:
 *  "FP PIN=… FID=… Size=… Valid=… TMP=…", "FACE PIN=… FID=… … TMP=…",
 *  "BIODATA Pin=… No=… Index=… Valid=… Duress=… Type=… MajorVer=… MinorVer=… Format=… Tmp=…"
 *  (Type 1 finger, 2/9 face, 8 palm). Anything else, an empty or broken template: skipped. */
export function parseTemplates(body: string): MachineTemplate[] {
  const out: MachineTemplate[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const m = /^(FP|FACE|BIODATA)\s+(.*)$/i.exec(raw.trim());
    if (!m) continue;
    const kind = m[1].toUpperCase() as TemplateKind;
    const pairs = m[2].split("\t").map((p) => {
      const i = p.indexOf("=");
      return i > 0 ? ([p.slice(0, i).trim(), p.slice(i + 1).trim()] as [string, string]) : null;
    }).filter((p): p is [string, string] => !!p);
    const get = (k: string) => pairs.find(([key]) => key.toLowerCase() === k)?.[1] ?? "";
    const pin = Number(get("pin"));
    const tmp = get("tmp");
    if (!Number.isInteger(pin) || pin <= 0 || !tmp || tmp.length > TMP_MAX || !/^[A-Za-z0-9+/=_-]+$/.test(tmp)) continue;
    const fields = pairs.filter(([k]) => !["pin", "tmp"].includes(k.toLowerCase()));
    if (kind === "BIODATA") {
      const type = Number(get("type"));
      const what = type === 1 ? "finger" : type === 2 || type === 9 ? "face" : type === 8 ? "palm" : null;
      if (!what) continue;
      out.push({ pin, kind, what, slotKey: `t${type}:${get("no") || "0"}:${get("index") || "0"}`.slice(0, 40), fields, tmp });
    } else {
      out.push({ pin, kind, what: kind === "FP" ? "finger" : "face", slotKey: `fid:${get("fid") || "0"}`.slice(0, 40), fields, tmp });
    }
  }
  return out;
}

/** The command that puts a kept template on a machine, in the way it came. */
export function templateCommand(t: { kind: TemplateKind; pin: number; fields: readonly (readonly [string, string])[]; tmp: string }): string {
  const rest = t.fields.map(([k, v]) => `\t${k}=${v}`).join("");
  if (t.kind === "BIODATA") return `DATA UPDATE BIODATA Pin=${t.pin}${rest}\tTmp=${t.tmp}`;
  return `DATA UPDATE ${t.kind === "FP" ? "FINGERTMP" : "FACE"} PIN=${t.pin}${rest}\tTMP=${t.tmp}`;
}
