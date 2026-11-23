"use client";

// A code's countdown (T14.7): "Code expires in 4:59" in the page's digits, red in the last 30
// seconds, "expired" at 0. It counts the seconds the server gave on this device's own clock (not
// a wall-clock time: a phone's clock may be wrong). Only a display — the server checks the code.
// Give it `key` = when the code was sent, so a new code starts again and the same one goes on.
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "cn";
import { countdown } from "@/lib/countdown";

/** Seconds left of `seconds`, counted from when the component first showed. */
export function useSecondsLeft(seconds: number) {
  const [end] = useState(() => Date.now() + seconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const over = now >= end;
  useEffect(() => {
    if (over) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [over]);
  return Math.max(0, (end - now) / 1000);
}

/** "4:59", "০:০৫" — minutes, then two-digit seconds, in the page's digits. */
export function useClock() {
  const format = useFormatter();
  return (secondsLeft: number) => {
    const c = countdown(secondsLeft);
    return `${format.number(c.m)}:${format.number(c.s, { minimumIntegerDigits: 2 })}`;
  };
}

export function CodeCountdown({ seconds, id = "code-countdown" }: { seconds: number; id?: string }) {
  const t = useTranslations("codeTimer");
  const left = useSecondsLeft(seconds);
  const clock = useClock();
  const c = countdown(left);
  return (
    <p id={id} role="timer" data-done={c.done} className={cn("text-sm font-medium tabular-nums", c.done || c.urgent ? "text-destructive" : "text-muted-foreground")}>
      {c.done ? t("expired") : t("left", { time: clock(left) })}
    </p>
  );
}
