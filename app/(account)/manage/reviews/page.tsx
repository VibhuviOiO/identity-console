import Link from "next/link";
import { forbidden } from "next/navigation";
import { ClipboardList, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { listReviews } from "@/lib/reviews";
import { listUsers, userName } from "@/lib/keycloak-admin";
import { workspaceAdmins } from "@/lib/workspace";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error } = await searchParams;
  const reviews = await listReviews();
  const admins = await workspaceAdmins();
  const users = await listUsers();
  const adminUsers = admins
    .map((admin) => users.find((user) => user.id === admin.user_id))
    .filter((user): user is NonNullable<typeof user> => Boolean(user));

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Access reviews"
        description="A periodic snapshot of who has access to what. Reviewers keep or revoke each entitlement, then close the campaign."
        action={<Link href="/manage" className={buttonClass("outline", "sm")}>People &amp; access</Link>}
      />
      {ok ? <Notice tone="success">Campaign closed.</Notice> : null}
      {error ? <Notice tone="danger">The review action could not be completed.</Notice> : null}

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plus className="size-4" /> Start a campaign</CardTitle>
          <CardDescription>Creates a snapshot of every current user × application entitlement. Snapshot size is O(users × apps).</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" action="/api/admin/reviews" className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="csrf" value={session.csrfToken} />
            <div className="flex-1"><Label htmlFor="review-name">Campaign name</Label><Input id="review-name" name="name" required maxLength={120} placeholder="Q4 access review" /></div>
            <div><Label htmlFor="review-due">Due date</Label><Input id="review-due" name="dueAt" type="date" /></div>
            <div>
              <Label htmlFor="reviewer">Reviewer</Label>
              <select id="reviewer" name="reviewerId" className="h-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm">
                {adminUsers.map((user) => <option key={user.id} value={user.id}>{userName(user)}</option>)}
              </select>
            </div>
            <SubmitButton>Create snapshot</SubmitButton>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {reviews.map((review) => (
          <Link key={review.id} href={`/manage/reviews/${review.id}`} className="block">
            <Card className="transition hover:border-blue-200 hover:shadow-sm">
              <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary-strong)]"><ClipboardList className="size-5" /></span>
                  <div>
                    <p className="text-sm font-semibold">{review.name}</p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Created {formatDate(review.created_at)}{review.due_at ? ` · Due ${formatDate(review.due_at)}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone={review.status === "open" ? "default" : "success"}>{review.status}</Badge>
                  <Badge tone="outline">{review.total} entitlements</Badge>
                  {review.pending > 0 ? <Badge tone="warning">{review.pending} pending</Badge> : null}
                  {review.revoked > 0 ? <Badge tone="danger">{review.revoked} revoked</Badge> : null}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
        {reviews.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-[var(--muted-foreground)]">No campaigns yet.</CardContent></Card> : null}
      </div>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
