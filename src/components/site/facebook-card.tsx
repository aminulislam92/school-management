// T26.3/T26.5: a Facebook video with no cover picture (Facebook gives no thumbnail) — its title on
// Facebook's blue with a play mark. The same card on the website and in the gallery settings.
import { Play } from "lucide-react";

/** A Facebook video with no cover: its title on Facebook's blue, with a play mark (the website shows the same). */
/** `mark`: off where a play button already sits on top (the website's tiles). */
export function FacebookCard({ title, mark = true, className = "" }: { title: string; mark?: boolean; className?: string }) {
  return (
    <div className={`flex size-full flex-col items-center justify-center gap-2 bg-[#1877f2] p-4 text-center text-white ${className}`}>
      {mark && <span className="grid size-11 place-items-center rounded-full bg-white/20"><Play className="size-5 translate-x-px fill-current" aria-hidden /></span>}
      {title && <span className="line-clamp-2 text-sm font-medium">{title}</span>}
    </div>
  );
}
