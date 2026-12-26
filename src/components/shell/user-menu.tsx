"use client";

import Link from "next/link";
import { ChevronDown, CircleUserRound, IdCard, KeyRound, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logoutAction } from "@/server/auth/actions";

export function UserMenu({
  name,
  roleLabels,
  signOutLabel,
  changePasswordLabel,
  myProfileLabel,
  myProfileHref = "/admin/my-profile",
}: {
  name: string;
  roleLabels: string[];
  signOutLabel: string;
  /** Leave out for users without a password (guardians log in with an SMS code). */
  changePasswordLabel?: string;
  /** Teachers and staff: their own profile (T11.5). */
  myProfileLabel?: string;
  /** The super admin's is /super/profile (T6.14). */
  myProfileHref?: string;
}) {
  return (
    <DropdownMenu>
      {/* T7.13: on a phone only an icon (the name is inside the menu), so the top bar fits 320 px */}
      <DropdownMenuTrigger render={<Button variant="ghost" className="gap-1 px-2 max-sm:size-8 max-sm:px-0" aria-label={name} />}>
        <CircleUserRound className="size-5 sm:hidden" aria-hidden />
        <span className="max-w-36 truncate max-sm:hidden">{name}</span>
        <ChevronDown className="size-4 opacity-60 max-sm:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="font-normal">
            <span className="block font-medium">{name}</span>
            <span className="block text-xs text-muted-foreground">{roleLabels.join(", ")}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {myProfileLabel && (
          <DropdownMenuItem render={<Link href={myProfileHref} />}>
            <IdCard className="size-4" />
            {myProfileLabel}
          </DropdownMenuItem>
        )}
        {changePasswordLabel && (
          <DropdownMenuItem render={<Link href="/change-password" />}>
            <KeyRound className="size-4" />
            {changePasswordLabel}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => logoutAction()}>
          <LogOut className="size-4" />
          {signOutLabel}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
