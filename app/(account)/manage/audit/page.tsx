import Link from "next/link";
import { forbidden } from "next/navigation";
import { ScrollText, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/page-header";
import { auditRetentionDays, listAuditPage } from "@/lib/audit";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string; ok?: string; error?: string; removed?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { cursor, ok, error, removed } = await searchParams;
  const page = await listAuditPage(100, cursor);
  const retentionDays = auditRetentionDays();
  const events = page.events;

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Audit log"
        description="Read-only record of admin and security actions. Stored in the account center SQLite database."
        action={<div className="flex flex-wrap items-center gap-2">
          <Link href="/manage" className={buttonClass("outline", "sm")}>Back to admin</Link>
          <ConfirmDialog
            trigger="Retention"
            title="Purge old audit events?"
            description={`Deletes audit events older than ${retentionDays} days for this workspace. Export them first if they are needed for DPDP evidence. This action is itself audited.`}
            action="/api/admin/audit/purge"
            csrf={session.csrfToken}
            fields={[{ name: "days", value: String(retentionDays) }]}
            confirmLabel="Purge old events"
          />
        </div>}
      />
      {ok === "purged" ? <Notice tone="success">Purged {removed || "0"} old audit event(s).</Notice> : null}
      {error ? <Notice tone="danger">The audit purge failed.</Notice> : null}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ScrollText className="size-4" /> Recent events</CardTitle>
          <CardDescription>{events.length} events, newest first. Policy: {retentionDays} days online. Secrets and tokens are never written here.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)]">
                <tr>
                  {["Time", "Actor", "Action", "Target", "Result", "Source"].map((head) => (
                    <th key={head} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {events.map((event) => (
                  <tr key={event.id} className="align-top">
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-[var(--muted-foreground)]">{formatDate(event.created_at)}</td>
                    <td className="px-3 py-3 text-xs">{event.actor_email || event.actor_id || "system"}</td>
                    <td className="px-3 py-3 font-mono text-[11px]">{event.action}</td>
                    <td className="px-3 py-3 text-xs">{event.target_email || event.target_id || "—"}</td>
                    <td className="px-3 py-3"><Badge tone={event.result === "ok" ? "success" : event.result === "denied" ? "warning" : "danger"}>{event.result}</Badge></td>
                    <td className="px-3 py-3 text-[11px] text-[var(--muted-foreground)]">{event.ip || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {events.length === 0 ? <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">No audit events yet.</p> : null}
          </div>
        </CardContent>
      </Card>
      <div className="mt-4 flex justify-between text-xs">
        <Link href="/manage/audit" className="text-[var(--primary)] underline">Newest</Link>
        {page.nextCursor ? <Link href={`/manage/audit?cursor=${encodeURIComponent(page.nextCursor)}`} className="text-[var(--primary)] underline">Next page</Link> : null}
      </div>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
