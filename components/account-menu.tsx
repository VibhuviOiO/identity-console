"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogOut, ShieldCheck, UserRound } from "lucide-react";
import { initials } from "@/lib/utils";

export function AccountMenu({
  name,
  email,
  csrf,
}: {
  name: string;
  email: string;
  csrf: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Manage your account"
        onClick={() => setOpen((value) => !value)}
        className="grid size-10 place-items-center rounded-full bg-[var(--muted)] text-xs font-semibold ring-1 ring-[var(--border)] transition hover:ring-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
      >
        {initials(name)}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-12 z-50 w-72 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xl"
        >
          <div className="border-b border-[var(--border)] px-4 py-4 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-[var(--muted)] text-base font-semibold">
              {initials(name)}
            </span>
            <p className="mt-2 truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-xs text-[var(--muted-foreground)]">{email}</p>
            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="mt-3 inline-flex h-9 items-center justify-center rounded-full border border-[var(--border)] px-4 text-xs font-medium hover:bg-[var(--muted)]"
            >
              Manage your account
            </Link>
          </div>
          <div className="p-1.5">
            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-[var(--muted)]"
            >
              <UserRound className="size-4 text-[var(--muted-foreground)]" />
              Personal information
            </Link>
            <Link
              href="/security"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-[var(--muted)]"
            >
              <ShieldCheck className="size-4 text-[var(--muted-foreground)]" />
              Security and sign-in
            </Link>
            <form method="post" action="/api/auth/logout">
              <input type="hidden" name="csrf" value={csrf} />
              <button
                type="submit"
                role="menuitem"
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-[var(--danger)] hover:bg-red-50"
              >
                <LogOut className="size-4" />
                Sign out
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
