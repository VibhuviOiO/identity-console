import Link from "next/link";
import {
  Activity,
  AppWindow,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Palette,
  ScrollText,
  ShieldCheck,
  ShieldEllipsis,
  UserRound,
  Waypoints,
  Users,
  UsersRound,
} from "lucide-react";
import type { Session } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { getBranding } from "@/lib/branding";
import { initials } from "@/lib/utils";
import { NavLink } from "./nav-link";

export async function AppShell({ session, children }: { session: Session; children: React.ReactNode }) {
  const displayName = session.name || session.email || session.username || "User";
  const admin = await isWorkspaceAdmin(session);
  const branding = await getBranding();

  return (
    <div
      className="min-h-screen bg-[var(--background)]"
      style={{
        "--primary": branding.primaryColor,
        "--primary-hover": branding.primaryColor,
        "--primary-strong": branding.primaryColor,
        "--primary-soft": `color-mix(in srgb, ${branding.primaryColor} 10%, white)`,
      } as React.CSSProperties}
    >
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/overview" className="flex items-center gap-3">
            {branding.logoUrl ? (
              <img src={branding.logoUrl} alt="" className="size-9 rounded-xl object-contain" />
            ) : (
              <span className="grid size-9 place-items-center rounded-xl bg-[var(--primary)] text-xs font-bold text-white shadow-sm">
                {initials(branding.name)}
              </span>
            )}
            <span>
              <span className="block text-sm font-semibold leading-tight">{branding.name}</span>
              <span className="block text-[11px] text-[var(--muted-foreground)]">{branding.tagline}</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            {branding.supportUrl ? (
              <a href={branding.supportUrl} className="hidden rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] hover:bg-[var(--muted)] sm:inline-flex">
                Support
              </a>
            ) : null}
            <span className="hidden text-right text-xs text-[var(--muted-foreground)] sm:block">
              <span className="block font-medium text-[var(--foreground)]">{displayName}</span>
              {session.email}
            </span>
            <span className="grid size-9 place-items-center rounded-full bg-[var(--muted)] text-xs font-semibold">
              {initials(displayName)}
            </span>
            <form method="post" action="/api/auth/logout">
              <input type="hidden" name="csrf" value={session.csrfToken} />
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-56 shrink-0 lg:block">
          <nav className="sticky top-24 space-y-1">
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted-foreground)]">
              Account
            </p>
            <NavLink href="/overview" icon={<LayoutDashboard />}>Overview</NavLink>
            <NavLink href="/profile" icon={<UserRound />}>Profile</NavLink>
            <NavLink href="/security" icon={<ShieldCheck />}>Security</NavLink>
            <NavLink href="/apps" icon={<AppWindow />}>Connected apps</NavLink>
            <NavLink href="/activity" icon={<Activity />}>Activity</NavLink>
            {admin ? (
              <>
                <p className="px-3 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted-foreground)]">
                  Admin
                </p>
                <NavLink href="/manage" icon={<UsersRound />}>People &amp; access</NavLink>
                <NavLink href="/manage/apps" icon={<Boxes />}>Applications</NavLink>
                <NavLink href="/manage/groups" icon={<Users />}>Groups</NavLink>
                <NavLink href="/manage/requests" icon={<ClipboardCheck />}>Access requests</NavLink>
                <NavLink href="/manage/reviews" icon={<ClipboardList />}>Access reviews</NavLink>
                <NavLink href="/manage/settings/security" icon={<ShieldEllipsis />}>Security policy</NavLink>
                <NavLink href="/manage/settings/social" icon={<Waypoints />}>Social login</NavLink>
                <NavLink href="/manage/settings/branding" icon={<Palette />}>Branding</NavLink>
                <NavLink href="/manage/audit" icon={<ScrollText />}>Audit log</NavLink>
              </>
            ) : null}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <nav className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 lg:hidden">
            <NavLink href="/overview" icon={<LayoutDashboard />}>Overview</NavLink>
            <NavLink href="/profile" icon={<UserRound />}>Profile</NavLink>
            <NavLink href="/security" icon={<ShieldCheck />}>Security</NavLink>
            <NavLink href="/apps" icon={<AppWindow />}>Apps</NavLink>
            <NavLink href="/activity" icon={<Activity />}>Activity</NavLink>
            {admin ? <NavLink href="/manage" icon={<UsersRound />}>Admin</NavLink> : null}
          </nav>
          <main className="pb-16">{children}</main>
        </div>
      </div>
    </div>
  );
}
