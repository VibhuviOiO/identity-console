import Link from "next/link";
import { Activity, LogIn, ShieldCheck, UserCog } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { listAuditPage } from "@/lib/audit";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

const LABELS: Record<string, { label: string; icon: React.ReactNode; tone: "default" | "success" | "warning" | "danger" | "outline" }> = {
  "auth.login": { label: "Signed in", icon: <LogIn className="size-3.5" />, tone: "success" },
  "auth.logout": { label: "Signed out", icon: <LogIn className="size-3.5" />, tone: "outline" },
  "account.profile.update": { label: "Profile updated", icon: <UserCog className="size-3.5" />, tone: "default" },
  "account.password.reset": { label: "Password reset requested", icon: <ShieldCheck className="size-3.5" />, tone: "warning" },
  "account.session.revoke": { label: "Session revoked", icon: <ShieldCheck className="size-3.5" />, tone: "warning" },
  "account.consent.revoke": { label: "App access revoked", icon: <ShieldCheck className="size-3.5" />, tone: "warning" },
  "admin.access.update": { label: "App access changed", icon: <UserCog className="size-3.5" />, tone: "default" },
  "admin.password.reset": { label: "Admin sent password reset", icon: <ShieldCheck className="size-3.5" />, tone: "warning" },
};

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  const session = await requireSession();
  const { cursor } = await searchParams;
  const page = await listAuditPage(50, cursor);
  const events = page.events.filter((event) => event.actor_id === session.userId || event.target_id === session.userId);

  return (
    <>
      <PageHeader eyebrow="Account" title="Activity" description="Recent sign-ins and security actions recorded by kcaccount and Keycloak." />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Activity className="size-4" /> Security activity</CardTitle>
          <CardDescription>Stored in the account center audit table; admin actions are available to admins in the audit log.</CardDescription>
        </CardHeader>
        <CardContent>
          {events.length ? (
            <div className="divide-y divide-[var(--border)]">
              {events.map((event) => {
                const detail = LABELS[event.action] || { label: event.action, icon: <Activity className="size-3.5" />, tone: "outline" as const };
                return (
                  <div key={event.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 grid size-8 place-items-center rounded-lg bg-[var(--muted)] text-[var(--muted-foreground)]">{detail.icon}</span>
                      <div>
                        <p className="text-sm font-medium">{detail.label}</p>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {formatDate(event.created_at)} · {event.ip || "IP unavailable"}
                        </p>
                      </div>
                    </div>
                    <Badge tone={detail.tone}>{event.result}</Badge>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">No activity recorded yet.</p>
          )}
        </CardContent>
      </Card>
      <div className="mt-4 flex justify-between text-xs">
        <Link href="/activity" className="text-[var(--primary)] underline">Newest</Link>
        {page.nextCursor ? <Link href={`/activity?cursor=${encodeURIComponent(page.nextCursor)}`} className="text-[var(--primary)] underline">Next page</Link> : null}
      </div>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
