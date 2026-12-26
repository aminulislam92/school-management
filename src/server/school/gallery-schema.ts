// The website gallery's forms (YouTube and Facebook video links, T26.1) (/admin/settings/website/gallery). No database: the forms and the server share it.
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

export type FacebookVideo = { id: string; url: string; reel: boolean };

/**
 * T26.1: a Facebook video or reel link as people copy it — /reel/<id>, /<page>/videos/<id> (also
 * /<page>/videos/<name>/<id>), /watch/?v=<id>, /video.php?v=<id>, on www., m., web., mbasic. or
 * touch. hosts. Gives the video's number and a clean link for Facebook's player (no tracking
 * query). "short" for links that hide the number (fb.watch, /share/v/, /share/r/): those need the
 * full link from the address bar. Null for anything else.
 */
export function facebookVideo(raw: string): FacebookVideo | "short" | null {
  const s = raw.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|web|mbasic|touch)\./, "");
  if (host === "fb.watch") return "short";
  if (host !== "facebook.com" && host !== "fb.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "share") return "short";
  const num = (x: string | null | undefined) => (x && /^\d{5,25}$/.test(x) ? x : null);
  if (parts[0] === "reel") {
    const id = num(parts[1]);
    return id ? { id, url: `https://www.facebook.com/reel/${id}`, reel: true } : null;
  }
  if (parts[0] === "watch" || parts[0] === "video.php") {
    const id = num(url.searchParams.get("v"));
    return id ? { id, url: `https://www.facebook.com/watch/?v=${id}`, reel: false } : null;
  }
  const at = parts.indexOf("videos");
  if (at >= 0) {
    const id = parts.slice(at + 1).map(num).find(Boolean) ?? null;
    if (!id) return null;
    const page = at > 0 ? `${parts.slice(0, at).map(encodeURIComponent).join("/")}/` : "";
    return { id, url: `https://www.facebook.com/${page}videos/${id}/`, reel: false };
  }
  return null;
}

/** Facebook's own player for a public video or reel (T26.5). */
export const facebookEmbed = (v: { url: string }) =>
  `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(v.url)}&show_text=false&autoplay=true`;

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

/** A video link: YouTube or Facebook (T26.1). */
export type VideoLink = { provider: "youtube"; youtubeId: string } | { provider: "facebook"; fbId: string; fbUrl: string; reel: boolean };

export const VideoInput = z.object({
  link: z.string().transform((s, ctx): VideoLink => {
    const yt = youtubeId(s);
    if (yt) return { provider: "youtube", youtubeId: yt };
    const fb = facebookVideo(s);
    if (fb && fb !== "short") return { provider: "facebook", fbId: fb.id, fbUrl: fb.url, reel: fb.reel };
    ctx.addIssue({ code: "custom", message: fb === "short" ? "fbShort" : "link" });
    return z.NEVER;
  }),
  title: z.string().trim().min(2, { message: "title" }).max(150, { message: "title" }),
  takenOn: day,
  /** Tall (9:16) player. A reel link ticks it by itself; a page video may be tall too. */
  vertical: z.boolean(),
});
export type VideoInput = z.infer<typeof VideoInput>;

export const parseVideoForm = (f: FormData) =>
  VideoInput.safeParse({ link: String(f.get("link") ?? ""), title: String(f.get("title") ?? ""), takenOn: String(f.get("takenOn") ?? ""), vertical: f.get("vertical") === "on" });

/** A reel always plays tall; a YouTube video never does (Shorts open on YouTube's own page). */
export const isVertical = (v: VideoInput) => v.link.provider === "facebook" && (v.link.reel || v.vertical);
export const parsePhotoMeta = (f: FormData) =>
  PhotoMeta.safeParse({ caption: String(f.get("caption") ?? ""), album: String(f.get("album") ?? ""), takenOn: String(f.get("takenOn") ?? "") });
