// The website's credit line (set by the super admin), no database: the form's rules, used by the
// form, the server and the tests. "<text> <name>", the name a link to the url when one is given.
export const FOOTER_CREDIT_DEFAULT = { on: true, text: "Designed & Developed by", name: "Diverce IT", url: "https://diverceit.com" as string | null };
export type FooterCredit = typeof FOOTER_CREDIT_DEFAULT;
export type FooterCreditField = "text" | "name" | "url";

const clean = (raw: string | null) => (raw ?? "").replace(/\s+/g, " ").trim();
const plain = (s: string) => !/[<>]/.test(s);

/** The form → the setting; switched off, the words are still kept (for switching on again). */
export function parseFooterCredit(get: (k: "on" | FooterCreditField) => string | null): { ok: true; value: FooterCredit } | { ok: false; error: FooterCreditField } {
  const on = get("on") === "on";
  const text = clean(get("text"));
  if ([...text].length > 80 || !plain(text)) return { ok: false, error: "text" };
  const name = clean(get("name"));
  if ((on && !name) || [...name].length > 60 || !plain(name)) return { ok: false, error: "name" };
  const raw = clean(get("url"));
  let url: string | null = null;
  if (raw) {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const u = new URL(withScheme);
      if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || withScheme.length > 200) return { ok: false, error: "url" };
      url = u.href.replace(/\/$/, u.pathname === "/" && !u.search && !u.hash ? "" : "/");
    } catch {
      return { ok: false, error: "url" };
    }
  }
  return { ok: true, value: { on, text, name, url } };
}
