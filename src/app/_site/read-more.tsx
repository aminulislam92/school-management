"use client";
// A long text on the school's home page (about us, the president's and the head's messages):
// the first lines, fading out, and a "Read more" button that opens the rest in place. The button
// shows only when the text really is longer than the box — measured in the browser, because how
// many lines a text takes depends on the screen; `long` (worked out from the length on the
// server) is the first guess, so a short text never flashes a button.
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export function ReadMore({
  children,
  long,
  more,
  less,
}: {
  children: React.ReactNode;
  long: boolean;
  more: string;
  less: string;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(long);

  useEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    const ro = new ResizeObserver(check); // also runs once right away
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const toggle = () => {
    setOpen((o) => !o);
    // closing a long text: bring its start back into view instead of leaving the reader far below
    if (open && box.current && box.current.getBoundingClientRect().top < 0) {
      box.current.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  };

  return (
    <div>
      <div
        ref={box}
        id={id}
        className={
          open
            ? undefined
            : `max-h-56 overflow-hidden ${overflows ? "[mask-image:linear-gradient(to_bottom,black_55%,transparent)]" : ""}`
        }
      >
        {children}
      </div>
      {(overflows || open) && (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={id}
          className="mt-3 inline-flex items-center gap-1 font-semibold text-[var(--site-main)] hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]"
        >
          {open ? less : more}
          {open ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
        </button>
      )}
    </div>
  );
}
