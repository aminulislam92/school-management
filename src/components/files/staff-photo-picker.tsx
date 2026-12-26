"use client";
// T18.11: "from a teacher's profile" — beside the head's / president's / a committee member's photo.
// Lists the staff now working who have a profile photo (head first; /api/files/staff-photos), with a
// search. Picking one hands the staff member's id to the place's own upload, which posts
// `fromStaff`: the server copies the photo, public, to that place. The profile keeps its own photo,
// still private — the dialog says the copy is for everyone to see.
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Eye, Search, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { StaffPhotoTarget } from "@/server/files/image-rules";

type Person = { id: number; nameBn: string | null; nameEn: string; designation: string; head: boolean; photo: string | null };

export function StaffPhotoPicker({ target, onPick, disabled, variant = "outline", className }: {
  target: StaffPhotoTarget;
  onPick: (staffId: number) => void;
  disabled?: boolean;
  variant?: "outline" | "secondary" | "ghost";
  className?: string;
}) {
  const t = useTranslations("files.staffPicker");
  const bn = useLocale() === "bn";
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState("");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"failed" | "forbidden" | null>(null);

  // Loads on the user's action (open, search), not in an effect.
  async function load(query: string) {
    setAsked(query);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/staff-photos?${new URLSearchParams({ for: target, ...(query ? { q: query } : {}) })}`);
      if (res.status === 403) return setError("forbidden");
      const data = (await res.json()) as { ok: boolean; staff: Person[] };
      if (!data.ok) throw new Error();
      setPeople(data.staff);
    } catch {
      setError("failed");
    } finally {
      setLoading(false);
    }
  }
  const name = (p: Person) => (bn && p.nameBn) || p.nameEn;

  return (
    <>
      <Button type="button" variant={variant} size="sm" disabled={disabled} className={className} data-staff-photos={target}
        onClick={() => { setOpen(true); void load(asked); }}>
        <UserRound className="size-4" />
        {t("open")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" id="staff-photo-dialog">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("hint")}</DialogDescription>
          </DialogHeader>
          <p className="flex items-start gap-2 rounded-md border border-sky-200 bg-sky-50 p-2.5 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100" id="staff-photo-public">
            <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t("public")}
          </p>
          <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); void load(q.trim()); }}>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} maxLength={100} aria-label={t("search")} id="staff-photo-q" />
            <Button type="submit" variant="outline"><Search className="size-4" /><span className="sr-only sm:not-sr-only">{t("find")}</span></Button>
          </form>
          {error && <p role="alert" className="text-sm text-destructive">{t(error)}</p>}
          {loading && !people ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("loading")}</p>
          ) : people && people.length === 0 ? (
            <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground" id="staff-photo-empty">{asked ? t("noneFound") : t("none")}</p>
          ) : (
            people && (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" id="staff-photo-grid" aria-busy={loading}>
                {people.map((p) => (
                  <li key={p.id}>
                    <button type="button" data-staff={p.id}
                      onClick={() => { setOpen(false); onPick(p.id); }}
                      className="group block w-full overflow-hidden rounded-md border text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                      <span className="relative block">
                        {/* eslint-disable-next-line @next/next/no-img-element -- a signed, short-lived address of a private photo */}
                        {p.photo && <img src={p.photo} alt="" loading="lazy" className="aspect-[3/4] w-full bg-muted object-cover transition group-hover:opacity-90" />}
                        {p.head && <Badge className="absolute left-1.5 top-1.5">{t("head")}</Badge>}
                      </span>
                      <span className="block px-2 py-1.5">
                        <span className="block truncate text-sm font-medium">{name(p)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{p.designation}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
