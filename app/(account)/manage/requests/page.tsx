import Link from "next/link";
import { forbidden } from "next/navigation";
import { Check, ShieldQuestion, X } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { listAccessRequests } from "@/lib/access-requests";
import { appDefinitions } from "@/lib/apps";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error } = await searchParams;
  const requests = await listAccessRequests("pending");
  const apps = new Map((await appDefinitions()).map((app) => [app.clientId, app]));

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Access requests"
        description="Approve or deny a member's request. Approval grants the viewer role immediately."
        action={<Link href="/manage" className={buttonClass("outline", "sm")}>People &amp; access</Link>}
      />
      {ok ? <Notice tone="success">Request decided.</Notice> : null}
      {error ? <Notice tone="danger">The request could not be decided.</Notice> : null}
      {requests.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <ShieldQuestion className="size-8 text-[var(--muted-foreground)]" />
          <p className="font-medium">No pending requests</p>
          <p className="text-sm text-[var(--muted-foreground)]">Members can request an app from their Connected apps page.</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => {
            const app = apps.get(request.client_id);
            return (
              <Card key={request.id}>
                <CardContent className="flex flex-col gap-3 p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-sm font-semibold">{request.user_email || request.user_id}</p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Requested <strong>{app?.name || request.client_id}</strong> · {formatDate(request.created_at)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <form method="post" action="/api/admin/requests">
                      <input type="hidden" name="csrf" value={session.csrfToken} />
                      <input type="hidden" name="id" value={request.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <SubmitButton><Check className="size-4" /> Approve</SubmitButton>
                    </form>
                    <form method="post" action="/api/admin/requests">
                      <input type="hidden" name="csrf" value={session.csrfToken} />
                      <input type="hidden" name="id" value={request.id} />
                      <input type="hidden" name="decision" value="deny" />
                      <SubmitButton variant="outline"><X className="size-4" /> Deny</SubmitButton>
                    </form>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
