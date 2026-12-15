// The manual's practice screens (T24.2): the picture and part positions scripts/manual-shots.ts
// saved for a chapter (public/manual/shots/<chapter>.jpg and .json), joined with the chapter's
// tour texts. Nothing until both files exist; a file that doesn't fit is ignored, never trusted.
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { TourStep } from "./markdown";

const DIR = path.join(process.cwd(), "public/manual/shots");
const n = z.number().int().min(0).max(10_000);
const Shot = z.object({
  width: z.number().int().min(320).max(4000),
  height: z.number().int().min(200).max(10_000),
  steps: z.array(z.object({ target: z.string().max(80), box: z.object({ x: n, y: n, w: n, h: n }).nullable() })).max(40),
});

export type MockStep = { text: string; box: { x: number; y: number; w: number; h: number } };
export type MockScreen = { src: string; width: number; height: number; steps: MockStep[] };

/** The practice screen for a chapter: its tour's steps whose part is on the picture, in order. */
export function mockScreen(slug: string, tour: TourStep[]): MockScreen | null {
  if (!/^[\w-]+$/.test(slug) || !tour.length) return null;
  const json = path.join(DIR, `${slug}.json`);
  if (!existsSync(json) || !existsSync(path.join(DIR, `${slug}.jpg`))) return null;
  try {
    const shot = Shot.parse(JSON.parse(readFileSync(json, "utf8")));
    const steps = tour.flatMap((s) => {
      const box = shot.steps.find((x) => x.target === s.target)?.box;
      return box && box.w > 0 && box.h > 0 && box.y < shot.height ? [{ text: s.text, box }] : [];
    });
    return steps.length ? { src: `/manual/shots/${slug}.jpg`, width: shot.width, height: shot.height, steps } : null;
  } catch {
    return null;
  }
}
