"use client";

// The list page's clickable row (marks it read, then opens its page) and "mark all read" (T14.2).
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markNotificationsReadAction } from "@/server/notifications/notification-actions";

export function RowLink({ id, link, read, children }: { id: number; link: string | null; read: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = () =>
    start(async () => {
      if (!read) await markNotificationsReadAction([id]);
      if (link) router.push(link);
      else router.refresh();
    });
  return (
    <button type="button" onClick={go} disabled={pending} className="block w-full text-left disabled:opacity-60">
      {children}
    </button>
  );
}

export function ReadAllButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => start(async () => { await markNotificationsReadAction("all"); router.refresh(); })} id="notifications-read-all-page">
      <CheckCheck className="size-4" />{label}
    </Button>
  );
}
