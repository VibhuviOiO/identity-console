import Link from "next/link";
import { ArrowUpRight, CheckCircle2, KeyRound, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { visibleApps } from "@/lib/apps";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { getUser } from "@/lib/keycloak-admin";
import { requireSession } from "@/lib/require-session";
import { workspaceName } from "@/lib/env";
import { initials } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const session = await requireSession();
  const apps = await visibleApps(session.claims);
  const admin = await isWorkspaceAdmin(session);
  let user = null;
  try {
    user = await getUser(session.userId);
  } catch {
    // Session claims still render if the Admin API is temporarily unavailable.
  }
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || session.name || session.email || "User";

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Overview"
        description="One account for every app in this workspace. Your profile, security and app access in one place."
        action={<Badge tone="success"><CheckCircle2 className="size-3" /> Signed in</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
            <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[var(--primary)] to-blue-500 text-2xl font-semibold text-white shadow-lg shadow-blue-500/20">
              {initials(name)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold">{name}</h2>
                {admin ? <Badge tone="default">Workspace admin</Badge> : <Badge tone="outline">Member</Badge>}
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--muted-foreground)]">
                <Mail className="size-3.5" /> {session.email}
              </p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Workspace: {workspaceName()} · Account ID {session.userId.slice(0, 8)}…
              </p>
            </div>
            <Link href="/profile" className={buttonClass("outline", "sm")}>Edit profile</Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><KeyRound className="size-4" /> Account security</CardTitle>
            <CardDescription>Your sign-in is protected by Keycloak.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--muted-foreground)]">Password</span>
              <Badge tone="success">Set</Badge>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--muted-foreground)]">Admin role</span>
              <Badge tone={admin ? "default" : "outline"}>{admin ? "Enabled" : "Not assigned"}</Badge>
            </div>
            <Link href="/security" className={buttonClass("ghost", "sm", "w-full justify-between")}>
              Review security <ArrowUpRight className="size-3.5" />
            </Link>
          </CardContent>
        </Card>
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="size-4 text-[var(--primary)]" /> Your apps</h2>
            <p className="text-sm text-[var(--muted-foreground)]">Apps are shown only when your account has a role for them.</p>
          </div>
          <span className="text-xs text-[var(--muted-foreground)]">{apps.length} assigned</span>
        </div>
        {apps.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {apps.map((app) => (
              <a
                key={app.id}
                href={app.href}
                target="_blank"
                rel="noreferrer"
                className="group rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
              >
                <div className="flex items-start justify-between">
                  <span className={`grid size-11 place-items-center rounded-xl bg-gradient-to-br text-lg font-bold ${app.accent}`}>
                    {app.initial}
                  </span>
                  <ArrowUpRight className="size-4 text-[var(--muted-foreground)] transition group-hover:text-[var(--primary)]" />
                </div>
                <h3 className="mt-4 font-semibold">{app.name}</h3>
                <p className="mt-1 text-sm text-[var(--muted-foreground)]">{app.description}</p>
                <p className="mt-4 text-xs font-medium text-[var(--primary)]">Open {app.name} →</p>
              </a>
            ))}
          </div>
        ) : (
          <Card><CardContent className="py-8 text-center text-sm text-[var(--muted-foreground)]">
            No apps assigned yet. Ask your workspace admin.
          </CardContent></Card>
        )}
      </section>

      <Card className="mt-6 border-blue-100 bg-blue-50/60">
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 text-[var(--primary)]" />
            <div>
              <p className="text-sm font-medium">Your account is managed by {workspaceName()}</p>
              <p className="text-xs text-[var(--muted-foreground)]">Sessions, connected apps and password policy are enforced by Keycloak.</p>
            </div>
          </div>
          <Link href="/apps" className={buttonClass("outline", "sm")}>Connected apps</Link>
        </CardContent>
      </Card>
    </>
  );
}
