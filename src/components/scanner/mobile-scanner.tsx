"use client";

// The computer's side of the mobile scanner (in the school panel's header). "Mobile scanner" shows
// a QR; phones that open it send what their cameras read, live (EventSource on /api/scan/stream).
// A scan goes into the box that has the cursor (like a USB scanner typing), or else opens the
// student: their dues on the fee collection page, their profile anywhere else.
// The QR stays for this browser tab (sessionStorage) until "Stop" or 12 hours.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ScanLine, Smartphone, X } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { scanHref, type ScanMessage } from "@/server/scanner/scan-rules";
import { endScannerAction, removeScannerPhoneAction, startScannerAction, type StartedScanner } from "@/server/scanner/scanner-actions";

type Phone = { id: number; name: string; online: boolean };
const STORE = "mobile-scanner";

const load = (): StartedScanner | null => {
  try {
    const v = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as StartedScanner | null;
    return v && new Date(v.expiresAt) > new Date() ? v : null;
  } catch {
    return null;
  }
};
const save = (v: StartedScanner | null) => {
  try {
    if (v) sessionStorage.setItem(STORE, JSON.stringify(v));
    else sessionStorage.removeItem(STORE);
  } catch {
    /* private window: the QR just won't survive a reload */
  }
};

/** Put a scanned code into the focused text box and submit its form, as a USB scanner would. */
function typeIntoFocused(text: string): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement) || el.readOnly || el.disabled || el.closest("[data-scanner-ui]")) return false;
  if (!["text", "search", ""].includes(el.type)) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.form?.requestSubmit();
  return true;
}

export function MobileScanner({ canFees }: { canFees: boolean }) {
  const t = useTranslations("scanner");
  const router = useRouter();
  const pathname = usePathname();
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);

  const [open, setOpen] = useState(false);
  const [pairing, setPairing] = useState<StartedScanner | null>(null);
  const [phones, setPhones] = useState<Phone[]>([]);
  const [last, setLast] = useState<{ s: ScanMessage; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  // the tab's QR, after a reload
  useEffect(() => {
    const v = load();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only in the browser
    if (v) setPairing(v);
  }, []);

  const onScan = useCallback(
    (s: ScanMessage) => {
      try {
        sessionStorage.setItem(`${STORE}:last`, String(s.id));
      } catch {
        /* fine */
      }
      setLast({ s, at: Date.now() });
      // a receipt opens itself; anything else goes into the focused search box first
      if (!(s.receipt && canFees) && typeIntoFocused(s.student?.code ?? s.code)) return;
      const href = scanHref(path.current, s, { fees: canFees });
      if (href) router.push(href);
    },
    [router, canFees],
  );

  // the live feed while there is a QR
  useEffect(() => {
    if (!pairing) return;
    // after a page load, continue after the last scan this tab got (a scan sent while the page was loading isn't lost)
    let after = 0;
    try {
      after = Number(sessionStorage.getItem(`${STORE}:last`)) || 0;
    } catch {
      /* fine */
    }
    const es = new EventSource(`/api/scan/stream?pairing=${pairing.id}${after ? `&after=${after}` : ""}`);
    es.addEventListener("phones", (e) => setPhones(JSON.parse((e as MessageEvent).data) as Phone[]));
    es.addEventListener("scan", (e) => onScan(JSON.parse((e as MessageEvent).data) as ScanMessage));
    const gone = () => {
      es.close();
      save(null);
      setPairing(null);
      setPhones([]);
    };
    es.addEventListener("end", gone);
    // EventSource gives up when the server says no — or when the page is just being left/reloaded,
    // so ask before dropping the QR: still on → connect again; ended, expired, logged out → drop it.
    let timer: ReturnType<typeof setTimeout> | undefined;
    es.onerror = () => {
      if (es.readyState !== EventSource.CLOSED) return; // it reconnects by itself
      timer = setTimeout(async () => {
        const r = await fetch(`/api/scan/stream?pairing=${pairing.id}&check=1`, { cache: "no-store" }).catch(() => null);
        if (r && (r.status === 410 || r.status === 403)) gone();
        else setRetry((n) => n + 1);
      }, 2000);
    };
    return () => {
      clearTimeout(timer);
      es.close();
    };
  }, [pairing, onScan, retry]);

  // the last scan's note fades after a few seconds
  useEffect(() => {
    if (!last) return;
    const id = setTimeout(() => setLast((x) => (x && Date.now() - x.at >= 5000 ? null : x)), 5200);
    return () => clearTimeout(id);
  }, [last]);

  async function start() {
    setBusy(true);
    setError(false);
    try {
      const p = await startScannerAction();
      save(p);
      setPairing(p);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    if (!pairing) return;
    setBusy(true);
    await endScannerAction(pairing.id).catch(() => false);
    save(null);
    setPairing(null);
    setPhones([]);
    setBusy(false);
  }
  async function remove(phoneId: number) {
    if (!pairing) return;
    await removeScannerPhoneAction(pairing.id, phoneId).catch(() => false);
    setPhones((ps) => ps.filter((p) => p.id !== phoneId));
  }

  const online = phones.filter((p) => p.online).length;
  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} id="scanner-button" aria-label={t("button")} className="relative max-lg:size-8 max-lg:px-0">
        <ScanLine className="size-4" />
        <span className="hidden lg:inline">{t("button")}</span>
        {pairing && <span className={cn("absolute right-1 top-1 size-2 rounded-full", online ? "bg-emerald-500" : "bg-amber-400")} aria-hidden />}
      </Button>

      {last && (
        <div role="status" data-scanner-ui id="scanner-last" className="fixed bottom-4 right-4 z-50 max-w-xs rounded-lg border bg-background p-3 text-sm shadow-lg">
          <div className="flex items-center gap-2 font-medium">
            <ScanLine className="size-4 text-emerald-600" />
            <span className="font-mono">{last.s.receipt?.receiptNo ?? last.s.student?.code ?? last.s.code}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {last.s.receipt ? last.s.receipt.name : last.s.student ? last.s.student.name : t("notFound")} · {last.s.phone}
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" data-scanner-ui id="scanner-dialog">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("intro")}</DialogDescription>
          </DialogHeader>
          {!pairing ? (
            <div className="space-y-2">
              <Button type="button" onClick={start} disabled={busy} id="scanner-start">
                <ScanLine className="size-4" />
                {busy ? t("starting") : t("start")}
              </Button>
              {error && <p role="alert" className="text-xs text-destructive">{t("startError")}</p>}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-2">
                <div className="size-52 rounded-md border bg-white p-2 [&_svg]:size-full" id="scanner-qr" dangerouslySetInnerHTML={{ __html: pairing.qrSvg }} />
                <p className="text-center text-xs text-muted-foreground">{t("scanThis")}</p>
                <p className="break-all text-center font-mono text-[11px] text-muted-foreground" id="scanner-url">{pairing.url}</p>
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("phones", { n: phones.length })}</p>
                {phones.length === 0 && <p className="text-xs text-muted-foreground">{t("noPhones")}</p>}
                <ul className="space-y-1" id="scanner-phones">
                  {phones.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 text-sm" data-phone={p.id}>
                      <Smartphone className="size-4 text-muted-foreground" />
                      <span className="truncate">{p.name}</span>
                      <span className={cn("text-xs", p.online ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>{p.online ? t("online") : t("away")}</span>
                      <Button type="button" variant="ghost" size="icon-sm" className="ml-auto" onClick={() => remove(p.id)} aria-label={t("remove", { name: p.name })}>
                        <X className="size-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1 rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                <p>{t("howItWorks")}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={stop} disabled={busy} id="scanner-stop">
                {t("stop")}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
