"use client";

// The side link columns on /admin/settings/website/side-links: shown or not, and per side a list
// to arrange — up / down / remove, a built-in link added from the list (the site's pages,
// government sites), the school's own link (a name and an address), back to the default list.
// The lists live in this component until "save" sends them as JSON (checked again on the server).
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ExternalLink, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveSideLinksAction, type SideLinksFormState } from "@/server/school/side-links-actions";
import { defaultSide, isDefaultSide, MAX_SIDE_LINKS, SIDE_KEYS, sideLabelKey, sideUrl, type SideItem, type SideKey, type SideSide } from "@/server/school/side-links";

type Props = { on: boolean; left: SideItem[]; right: SideItem[]; board: string | null; notNow: SideKey[] };

export function SideLinksEditor({ on, left: left0, right: right0, board, notNow }: Props) {
  const t = useTranslations("websiteSettings.sideLinks");
  const [state, action, pending] = useActionState<SideLinksFormState, FormData>(saveSideLinksAction, { at: 0 });
  const [left, setLeft] = useState(left0);
  const [right, setRight] = useState(right0);
  return (
    <form action={action} className="max-w-5xl space-y-6">
      <input type="hidden" name="left" value={JSON.stringify(left)} />
      <input type="hidden" name="right" value={JSON.stringify(right)} />
      <label className="flex items-start gap-2 rounded-xl border bg-card p-4 text-sm">
        <input type="checkbox" name="on" defaultChecked={state.values?.on ?? on} key={state.at} className="mt-1" id="side-links-on" />
        <span>
          <span className="block font-medium">{t("on")}</span>
          <span className="block text-muted-foreground">{t("onHint")}</span>
        </span>
      </label>
      <div className="grid gap-6 lg:grid-cols-2">
        <SideCard side="left" items={left} setItems={setLeft} board={board} notNow={notNow} />
        <SideCard side="right" items={right} setItems={setRight} board={board} notNow={notNow} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="side-links-save">{t("save")}</Button>
        {state.saved && <span className="text-sm text-green-700" role="status">{t("saved")}</span>}
        {state.error && <span className="text-sm text-destructive" role="alert">{t(`errors.${state.error as "form"}`, { max: MAX_SIDE_LINKS })}</span>}
      </div>
    </form>
  );
}

function SideCard({ side, items, setItems, board, notNow }: { side: SideSide; items: SideItem[]; setItems: (f: (l: SideItem[]) => SideItem[]) => void; board: string | null; notNow: SideKey[] }) {
  const t = useTranslations("websiteSettings.sideLinks");
  const ts = useTranslations("site");
  const pick = useRef<HTMLSelectElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const url = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<"label" | "url" | null>(null);
  const builtIn = (k: SideKey) => ts(sideLabelKey(k, board) as Parameters<typeof ts>[0]);
  const used = new Set(items.flatMap((i) => ("key" in i ? [i.key] : [])));
  const free = SIDE_KEYS.filter((k) => !used.has(k));
  const full = items.length >= MAX_SIDE_LINKS;

  const move = (i: number, step: number) => setItems((l) => {
    const n = [...l];
    [n[i], n[i + step]] = [n[i + step], n[i]];
    return n;
  });
  const addBuiltIn = () => {
    const k = pick.current?.value as SideKey | "";
    if (!k || full) return;
    setItems((l) => [...l, { key: k }]);
    if (pick.current) pick.current.value = "";
  };
  const addOwn = () => {
    const label = name.current?.value.trim() ?? "";
    const href = sideUrl(url.current?.value ?? "");
    if (!label || label.length > 60) return setError("label");
    if (!href) return setError("url");
    if (full) return;
    setError(null);
    setItems((l) => [...l, { label, url: href }]);
    if (name.current) name.current.value = "";
    if (url.current) url.current.value = "";
  };
  const enter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); addOwn(); } };

  return (
    <Card id={`side-${side}`}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{t(side)}</CardTitle>
        {isDefaultSide(items, side)
          ? <span className="text-xs text-muted-foreground">{t("isDefault")}</span>
          : <Button type="button" variant="ghost" size="sm" onClick={() => setItems(() => defaultSide(side))}><RotateCcw className="size-4" />{t("reset")}</Button>}
      </CardHeader>
      <CardContent className="space-y-4">
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ol className="divide-y rounded-lg border">
            {items.map((item, i) => (
              <li key={"key" in item ? item.key : `own-${i}-${item.url}`} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  {"key" in item ? (
                    <>
                      <span className="block">{builtIn(item.key)}</span>
                      {notNow.includes(item.key) && <span className="block text-xs text-amber-700">{t(item.key === "board" ? "boardMissing" : "notNow")}</span>}
                    </>
                  ) : (
                    <>
                      <span className="block">{item.label}</span>
                      <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">{item.url}{!item.url.startsWith("/") && <ExternalLink className="size-3 shrink-0" aria-hidden />}</span>
                    </>
                  )}
                </span>
                <Button type="button" variant="ghost" size="icon" className="size-8" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("up")}><ArrowUp className="size-4" /></Button>
                <Button type="button" variant="ghost" size="icon" className="size-8" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={t("down")}><ArrowDown className="size-4" /></Button>
                <Button type="button" variant="ghost" size="icon" className="size-8 text-destructive" onClick={() => setItems((l) => l.filter((_, j) => j !== i))} aria-label={t("remove")}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ol>
        )}

        {full ? <p className="text-sm text-muted-foreground">{t("full", { max: MAX_SIDE_LINKS })}</p> : (
          <>
            {free.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor={`side-${side}-pick`}>{t("addBuiltIn")}</Label>
                <div className="flex gap-2">
                  <select ref={pick} id={`side-${side}-pick`} defaultValue="" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm">
                    <option value="">{t("pick")}</option>
                    {free.map((k) => <option key={k} value={k}>{builtIn(k)}</option>)}
                  </select>
                  <Button type="button" variant="outline" size="sm" className="h-9" onClick={addBuiltIn}><Plus className="size-4" />{t("add")}</Button>
                </div>
              </div>
            )}
            <fieldset className="space-y-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{t("addOwn")}</legend>
              <div className="grid gap-2 sm:grid-cols-[1fr_1.3fr]">
                <Input ref={name} placeholder={t("label")} aria-label={t("label")} maxLength={60} onKeyDown={enter} aria-invalid={error === "label" || undefined} />
                <Input ref={url} placeholder={t("url")} aria-label={t("url")} maxLength={300} onKeyDown={enter} inputMode="url" aria-invalid={error === "url" || undefined} />
              </div>
              <p className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`} role={error ? "alert" : undefined}>
                {error ? t(`errors.${error}`, { max: MAX_SIDE_LINKS }) : t("urlHint")}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={addOwn}><Plus className="size-4" />{t("add")}</Button>
            </fieldset>
          </>
        )}
      </CardContent>
    </Card>
  );
}
