"use client";

// The phone's scanner: joins the computer's QR once (keeps its key in this tab), then the back
// camera reads barcodes (the ID card's student code) and QR codes and sends each to the computer.
// Reading: ZXing always, plus the browser's own BarcodeDetector where it exists (Android Chrome).
// A beep and a buzz for each code; the same code again within 2.5 s is the camera seeing it twice.
// Also: type a code by hand. Every 20 s it tells the server it's still here.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, CameraOff, CheckCircle2, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SAME_CODE_MS } from "@/server/scanner/scan-rules";

type Sent = { code: string; ok: boolean; at: number };
type State = "joining" | "ready" | "expired" | "full" | "gone";

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (beep as unknown as { ctx?: AudioContext }).ctx ?? new Ctx();
    (beep as unknown as { ctx?: AudioContext }).ctx = ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 1200;
    g.gain.value = 0.15;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.09);
  } catch {
    /* no sound: fine */
  }
  navigator.vibrate?.(60);
}

type Detector = { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> };

export function ScannerPhone({ token, school }: { token: string; school: string }) {
  const t = useTranslations("scanner.phone");
  const [state, setState] = useState<State>("joining");
  const [name, setName] = useState("");
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "denied" | "insecure">("off");
  const [sent, setSent] = useState<Sent[]>([]);
  const [readers, setReaders] = useState("");
  const key = useRef<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stopCamera = useRef<() => void>(() => {});
  const lastCode = useRef<{ code: string; at: number } | null>(null);
  const store = `scan-key:${token.slice(0, 12)}`;

  // join once per tab
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const kept = JSON.parse(sessionStorage.getItem(store) ?? "null") as { key: string; name: string } | null;
        if (kept) {
          key.current = kept.key;
          setName(kept.name);
          setState("ready");
          return;
        }
      } catch {
        /* no storage: join again */
      }
      const r = await fetch("/api/scan/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
        .then((x) => x.json() as Promise<{ ok: boolean; key?: string; name?: string; error?: string }>)
        .catch(() => null);
      if (!alive) return;
      if (r?.ok && r.key) {
        key.current = r.key;
        setName(r.name ?? "");
        try {
          sessionStorage.setItem(store, JSON.stringify({ key: r.key, name: r.name }));
        } catch {
          /* fine */
        }
        setState("ready");
      } else setState(r?.error === "full" ? "full" : "expired");
    })();
    return () => {
      alive = false;
    };
  }, [token, store]);

  const send = useCallback(async (code?: string): Promise<boolean> => {
    if (!key.current) return false;
    const r = await fetch("/api/scan/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.current, ...(code ? { code } : {}) }) })
      .then((x) => x.json() as Promise<{ ok: boolean; error?: string }>)
      .catch(() => ({ ok: false, error: "network" }));
    if (!r.ok && r.error === "gone") {
      stopCamera.current();
      setState("gone");
    }
    return r.ok;
  }, []);

  // "still here"
  useEffect(() => {
    if (state !== "ready") return;
    const id = setInterval(() => void send(), 20_000);
    return () => clearInterval(id);
  }, [state, send]);

  const found = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const now = Date.now();
      if (lastCode.current && lastCode.current.code === code && now - lastCode.current.at < SAME_CODE_MS) return;
      lastCode.current = { code, at: now };
      beep();
      const ok = await send(code);
      setSent((s) => [{ code, ok, at: now }, ...s].slice(0, 8));
    },
    [send],
  );

  async function startCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCamera("insecure");
      return;
    }
    setCamera("starting");
    beep(); // unlocks sound on iPhone (needs a tap)
    const v = video.current!;
    try {
      // ZXing always reads (it worked everywhere we tried); the browser's own BarcodeDetector reads
      // the same video too where it exists — on some Android phones it is there but finds nothing
      // (it needs a Google Play Services module), so it can't be the only reader.
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.QR_CODE, BarcodeFormat.EAN_13, BarcodeFormat.CODE_39]);
      hints.set(DecodeHintType.TRY_HARDER, true);
      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
        v,
        (result) => {
          if (result) void found(result.getText());
        },
      );
      // keep the lens focusing on near things where the phone allows it
      const track = (v.srcObject as MediaStream | null)?.getVideoTracks()[0];
      await track?.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});

      let running = true;
      const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
      const formats = BD ? await BD.getSupportedFormats().catch(() => [] as string[]) : [];
      if (BD && formats.includes("code_128")) {
        const detector = new BD({ formats: ["code_128", "qr_code", "ean_13", "code_39"].filter((f) => formats.includes(f)) });
        const loop = async () => {
          if (!running) return;
          try {
            const codes = await detector.detect(v);
            if (codes[0]) await found(codes[0].rawValue);
          } catch {
            /* a frame it couldn't read */
          }
          setTimeout(loop, 200);
        };
        void loop();
      }
      setReaders(BD && formats.includes("code_128") ? "ZXing + Chrome" : "ZXing");
      stopCamera.current = () => {
        running = false;
        controls.stop();
      };
      setCamera("on");
    } catch {
      stopCamera.current();
      setCamera("denied");
    }
  }

  function stop() {
    stopCamera.current();
    stopCamera.current = () => {};
    setCamera("off");
  }
  useEffect(() => () => stopCamera.current(), []);

  if (state === "joining") return <p className="p-6 text-center text-sm text-muted-foreground">{t("joining")}</p>;
  if (state !== "ready") {
    return (
      <div className="space-y-2 rounded-lg border p-6 text-center" id="scan-stopped">
        <h1 className="text-lg font-semibold">{t(`${state}Title`)}</h1>
        <p className="text-sm text-muted-foreground">{t(state)}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4" id="scan-ready">
      <div>
        <h1 className="text-lg font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("connected", { school, name })}</p>
      </div>

      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-black">
        <video ref={video} className="size-full object-cover" muted playsInline />
        {camera === "on" && <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" aria-hidden />}
        {camera !== "on" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-white">
            {camera === "insecure" ? t("insecure") : camera === "denied" ? t("denied") : camera === "starting" ? t("starting") : t("tapToStart")}
          </div>
        )}
      </div>
      {camera === "on" && <p className="text-center text-xs text-muted-foreground">{t("hold", { readers })}</p>}
      {camera === "on" ? (
        <Button type="button" variant="outline" className="w-full" onClick={stop} id="camera-stop">
          <CameraOff className="size-4" />
          {t("stopCamera")}
        </Button>
      ) : (
        <Button type="button" className="w-full" onClick={startCamera} disabled={camera === "starting"} id="camera-start">
          <Camera className="size-4" />
          {t("startCamera")}
        </Button>
      )}

      <form
        className="flex gap-2"
        id="scan-manual"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const input = f.elements.namedItem("code") as HTMLInputElement;
          lastCode.current = null; // typed on purpose: send even if just scanned
          void found(input.value);
          input.value = "";
        }}
      >
        <Input name="code" placeholder={t("typePlaceholder")} autoComplete="off" autoCapitalize="off" className="flex-1" aria-label={t("typeLabel")} />
        <Button type="submit" variant="outline" aria-label={t("send")}>
          <Send className="size-4" />
        </Button>
      </form>

      <div className="space-y-1">
        <p className="text-sm font-medium">{t("sentTitle")}</p>
        {sent.length === 0 && <p className="text-xs text-muted-foreground">{t("noneYet")}</p>}
        <ul className="space-y-1" id="scan-sent">
          {sent.map((s) => (
            <li key={s.at} className="flex items-center gap-2 text-sm">
              {s.ok ? <CheckCircle2 className="size-4 text-emerald-600" /> : <XCircle className="size-4 text-destructive" />}
              <span className="truncate font-mono">{s.code}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
