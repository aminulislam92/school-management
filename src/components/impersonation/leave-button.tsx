"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LeaveButton({ action, label }: { action: () => Promise<{ url: string | null }>; label: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="ml-auto h-7"
      disabled={pending}
      id="impersonation-leave"
      onClick={() =>
        start(async () => {
          const r = await action();
          window.location.href = r.url ?? "/login";
        })
      }
    >
      <LogOut className="size-3.5" />
      {label}
    </Button>
  );
}
