import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { Check, ClipboardList, Download, Lock, Mail, RefreshCw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { getReview } from "@/lib/reviews";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ReviewDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; pending?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { id } = await params;
  const { ok, error, pending } = await searchParams;
  const review = await getReview(id);
  if (!review) notFound();
  const decided = review.items.filter((item) => item.decision !== "pending").length;
  const pendingCount = review.items.length - decided;
  const revoked = review.items.filter((item) => item.decision === "revoke").length;
  const progress = review.items.length ? Math.round((decided / review.items.length) * 100) : 100;

  return (
    <>
      <PageHeader
        eyebrow="Access review"
        title={review.name}
        description={`Created ${formatDate(review.created_at)}${review.due_at ? ` · Due ${formatDate(review.due_at)}` : ""}. Snapshot ${review.items.length} entitlements.`}
        action={<div className="flex flex-wrap gap-2">
          <Link href="/manage/reviews" className={buttonClass("outline", "sm")}>All campaigns</Link>
          <a href={`/api/admin/reviews/${review.id}/export`} className={buttonClass("outline", "sm")}><Download className="size-3.5" /> CSV</a>
          <form method="post" action="/api/admin/reviews/remind">
            <input type="hidden" name="csrf" value={session.csrfToken} />
            <input type="hidden" name="reviewId" value={review.id} />
            <button type="submit" className={buttonClass("outline", "sm")}><Mail className="size-3.5" /> Remind reviewer</button>
          </form>
        </div>}
      />
      {ok ? <Notice tone="success">{ok === "reminder" ? "Reminder sent to the reviewer." : ok === "closed" ? "Campaign closed." : "Campaign updated."}</Notice> : null}
      {error ? <Notice tone="danger">{error === "mail" ? "SMTP is not configured, so the reminder was not sent." : "The review action could not be completed."}</Notice> : null}
      {review.status === "snapshotting" ? (
        <Notice tone="success">
          Snapshot is running: {review.job?.users_done || 0} users processed. Refresh this page to see progress.
          <span className="ml-2 inline-flex"><a href={`/manage/reviews/${review.id}`} className="underline">Refresh</a></span>
        </Notice>
      ) : null}
      {pending ? <Notice tone="danger">{pending} entitlement(s) are still pending. Decide every item before closing.</Notice> : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Status" value={review.status} />
        <Stat label="Entitlements" value={String(review.items.length)} />
        <Stat label="Pending" value={String(pendingCount)} />
        <Stat label="Revoked" value={String(revoked)} />
        <Stat label="Reviewer" value={review.reviewer_email || "unassigned"} />
      </div>

      <Card className="mb-4">
        <CardContent className="p-5">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span>{decided} of {review.items.length} decided</span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--muted)]">
            <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${progress}%` }} />
          </div>
          {review.status === "open" && pendingCount === 0 ? (
            <form method="post" action="/api/admin/reviews/close" className="mt-4">
              <input type="hidden" name="csrf" value={session.csrfToken} />
              <input type="hidden" name="reviewId" value={review.id} />
              <SubmitButton><Lock className="size-4" /> Close campaign</SubmitButton>
            </form>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ClipboardList className="size-4" /> Entitlements</CardTitle>
          <CardDescription>Keep leaves access unchanged. Revoke removes direct viewer/editor/admin app roles immediately. Group-derived access must be removed from the group separately.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)]">
                <tr>{["Person", "Application", "Decision", "Actions"].map((head) => <th key={head} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">{head}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {review.items.map((item) => (
                  <tr key={item.id} className="align-middle">
                    <td className="px-3 py-3"><p className="font-medium">{item.user_email || item.user_id}</p></td>
                    <td className="px-3 py-3 text-xs">{item.app_name || item.client_id}</td>
                    <td className="px-3 py-3"><Badge tone={item.decision === "keep" ? "success" : item.decision === "revoke" ? "danger" : "warning"}>{item.decision}</Badge></td>
                    <td className="px-3 py-3">
                      {review.status === "open" && item.decision === "pending" ? (
                        <div className="flex gap-2">
                          <form method="post" action="/api/admin/reviews/decide">
                            <input type="hidden" name="csrf" value={session.csrfToken} />
                            <input type="hidden" name="reviewId" value={review.id} />
                            <input type="hidden" name="itemId" value={item.id} />
                            <input type="hidden" name="decision" value="keep" />
                            <SubmitButton variant="outline"><Check className="size-3.5" /> Keep</SubmitButton>
                          </form>
                          <form method="post" action="/api/admin/reviews/decide">
                            <input type="hidden" name="csrf" value={session.csrfToken} />
                            <input type="hidden" name="reviewId" value={review.id} />
                            <input type="hidden" name="itemId" value={item.id} />
                            <input type="hidden" name="decision" value="revoke" />
                            <SubmitButton variant="destructive"><X className="size-3.5" /> Revoke</SubmitButton>
                          </form>
                        </div>
                      ) : <span className="text-[11px] text-[var(--muted-foreground)]">{item.decided_by ? `by ${item.decided_by}` : "—"}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {review.items.length === 0 ? <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">This snapshot has no entitlements.</p> : null}
          </div>
        </CardContent>
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <Card><CardContent className="p-4"><p className="text-[11px] uppercase tracking-wide text-[var(--muted-foreground)]">{label}</p><p className="mt-1 text-lg font-semibold capitalize">{value}</p></CardContent></Card>;
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
