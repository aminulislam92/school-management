"use server";

// The people on the machines (T23.3): one card, a card list, and a machine's "send now" /
// "send everything again". The admin only (timeAttendance.setup; module).
import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { parseCsv } from "@/lib/csv";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { cleanCard, readCardSheet } from "./people-rules";
import { ensureIdentities, importCards, resendAll, setCard, syncDevice } from "./people";

const MAX_FILE = 2 * 1024 * 1024;
const refresh = () => {
  revalidatePath("/admin/time-attendance/people");
  revalidatePath("/admin/time-attendance/devices");
};

export type CardState = { error?: string; value?: string; saved?: boolean; at?: number };

export async function setCardAction(identityId: number, _prev: CardState, formData: FormData): Promise<CardState> {
  const user = await assertPermission("timeAttendance.setup");
  const value = String(formData.get("card") ?? "");
  const card = cleanCard(value);
  if (card === null) return { error: "card", value, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await setCard(sdb, school.id, identityId, card || null, user.id);
  if (!r.ok) return { error: r.error, value, at: Date.now() };
  refresh();
  return { saved: true, at: Date.now() };
}

export type ImportState = { error?: string; lines?: { line: number; why: string }[]; changed?: number; at?: number };

const cellText = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && "richText" in v) return v.richText.map((r) => r.text).join("");
  if (typeof v === "object" && "text" in v) return String(v.text);
  if (typeof v === "object" && "result" in v) return String(v.result ?? "");
  return String(v);
};

/** A card list: the people Excel with its card column filled in (or a CSV with PIN and Card). */
export async function importCardsAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const user = await assertPermission("timeAttendance.setup");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "noFile", at: Date.now() };
  if (file.size > MAX_FILE) return { error: "tooBig", at: Date.now() };
  const data = await file.arrayBuffer();
  const bytes = new Uint8Array(data);
  let cells: string[][];
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(data);
    } catch {
      return { error: "notReadable", at: Date.now() };
    }
    const ws = wb.worksheets[0];
    if (!ws) return { error: "notReadable", at: Date.now() };
    cells = [];
    ws.eachRow({ includeEmpty: true }, (row) => cells.push((row.values as ExcelJS.CellValue[]).slice(1).map(cellText)));
  } else {
    const text = new TextDecoder("utf-8").decode(bytes);
    if (text.includes("�")) return { error: "notReadable", at: Date.now() };
    cells = parseCsv(text);
  }
  const sheet = readCardSheet(cells);
  if (!sheet.ok) return { error: sheet.error, lines: "lines" in sheet ? sheet.lines : undefined, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await importCards(sdb, school.id, sheet.rows, user.id);
  if (!r.ok) return { error: "lines", lines: r.lines, at: Date.now() };
  refresh();
  return { changed: r.changed, at: Date.now() };
}

/** A machine brought up to date now (the scheduler does it every 5 minutes anyway). */
export async function syncDeviceAction(deviceId: number) {
  await assertPermission("timeAttendance.setup");
  const { school, sdb } = await getSchoolDb();
  await ensureIdentities(sdb, school.id);
  await syncDevice(sdb, school.id, deviceId);
  refresh();
}

/** A machine emptied or replaced: everyone sent to it again. */
export async function resendAllAction(deviceId: number) {
  const user = await assertPermission("timeAttendance.setup");
  const { school, sdb } = await getSchoolDb();
  await resendAll(sdb, school.id, deviceId, user.id);
  refresh();
}
