// Search Console's "HTML tag" code for a school on its own domain (T19.7). The school may paste
// the whole tag (<meta name="google-site-verification" content="…" />) or only the code; only the
// code is kept. Empty = none. No database here, so it can be tested.
const CODE = /^[A-Za-z0-9_-]{20,80}$/;

export function parseVerification(input: string): { ok: true; code: string | null } | { ok: false } {
  const v = input.trim();
  if (!v) return { ok: true, code: null };
  const tag = /content\s*=\s*["']([^"']+)["']/i.exec(v);
  const code = (tag ? tag[1] : v).trim();
  if (tag && !/google-site-verification/i.test(v)) return { ok: false };
  return CODE.test(code) ? { ok: true, code } : { ok: false };
}
