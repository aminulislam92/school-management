// The website gallery's forms (/admin/settings/website/gallery). No database: the forms and the server share it.
import { z } from "zod";
import { isYmd } from "@/lib/dates";

export const MAX_PHOTOS = 300;
export const MAX_VIDEOS = 100;

/**
 * The video's id from a YouTube link as people copy it: watch?v=, youtu.be/, shorts/, embed/,
 * live/, m. or music. hosts, with or without https://; or the bare 11-character id. Null otherwise.
 */
export function youtubeId(raw: string): string | null {
  const s = raw.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = url.searchParams.get("v") ?? /^\/(?:shorts|embed|live|v)\/([^/?#]+)/.exec(url.pathname)?.[1] ?? null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const youtubeEmbed = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;

const text = (max: number) => z.string().trim().max(max, { message: "tooLong" }).transform((s) => s || null);
const day = z
  .string()
  .trim()
  .refine((s) => s === "" || isYmd(s), { message: "date" })
  .transform((s) => s || null);

export const PhotoMeta = z.object({ caption: text(150), album: text(80), takenOn: day });
export type PhotoMeta = z.infer<typeof PhotoMeta>;

export const VideoInput = z.object({
  youtubeId: z.string().transform((s, ctx) => {
    const id = youtubeId(s);
    if (!id) {
      ctx.addIssue({ code: "custom", message: "link" });
      return z.NEVER;
    }
    return id;
  }),
  title: z.string().trim().min(2, { message: "title" }).max(150, { message: "title" }),
  takenOn: day,
});
export type VideoInput = z.infer<typeof VideoInput>;

export const parseVideoForm = (f: FormData) =>
  VideoInput.safeParse({ youtubeId: String(f.get("link") ?? ""), title: String(f.get("title") ?? ""), takenOn: String(f.get("takenOn") ?? "") });
export const parsePhotoMeta = (f: FormData) =>
  PhotoMeta.safeParse({ caption: String(f.get("caption") ?? ""), album: String(f.get("album") ?? ""), takenOn: String(f.get("takenOn") ?? "") });
