// A manual chapter's text (markdown.ts's blocks) as the page shows it: big, plain, easy to follow —
// numbered steps in circles, notes in a coloured box, pictures framed. Works on the server.
import Link from "next/link";
import { Lightbulb } from "lucide-react";
import type { Block, Inline } from "@/server/manual/markdown";

function Text({ v }: { v: Inline[] }) {
  return (
    <>
      {v.map((x, i) =>
        x.t === "b" ? <strong key={i} className="font-semibold">{x.v}</strong>
        : x.t === "code" ? <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{x.v}</code>
        : x.t === "a" ? (x.href.startsWith("/")
          ? <Link key={i} href={x.href} className="font-medium text-primary underline underline-offset-4">{x.v}</Link>
          : <a key={i} href={x.href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4">{x.v}</a>)
        : x.v,
      )}
    </>
  );
}

export function ManualBody({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-4 text-[1.05rem] leading-8">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h2": return <h2 key={i} id={b.id} className="scroll-mt-20 pt-4 text-xl font-semibold"><Text v={b.v} /></h2>;
          case "h3": return <h3 key={i} id={b.id} className="scroll-mt-20 pt-2 text-lg font-semibold"><Text v={b.v} /></h3>;
          case "p": return <p key={i}><Text v={b.v} /></p>;
          case "ul": return <ul key={i} className="list-disc space-y-1.5 pl-6">{b.items.map((x, j) => <li key={j}><Text v={x} /></li>)}</ul>;
          case "ol": return (
            <ol key={i} className="space-y-3">
              {b.items.map((x, j) => (
                <li key={j} className="flex gap-3">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground" aria-hidden>{(j + 1).toLocaleString("bn-BD")}</span>
                  <span className="min-w-0 flex-1"><Text v={x} /></span>
                </li>
              ))}
            </ol>
          );
          case "note": return (
            <p key={i} className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-base leading-7 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
              <Lightbulb className="mt-1 size-5 shrink-0" aria-hidden />
              <span><Text v={b.v} /></span>
            </p>
          );
          case "video": return (
            <figure key={i} className="space-y-1">
              {/* preload="none": nothing is downloaded until they press play (phones, data) */}
              <video src={b.src} controls preload="none" playsInline className="w-full rounded-lg border bg-black shadow-sm" aria-label={b.alt} />
              <figcaption className="text-sm text-muted-foreground">{b.alt}</figcaption>
            </figure>
          );
          case "img": return (
            // eslint-disable-next-line @next/next/no-img-element -- the manual's own pictures (public/manual)
            <img key={i} src={b.src} alt={b.alt} loading="lazy" className="w-full rounded-lg border shadow-sm" />
          );
        }
      })}
    </div>
  );
}
