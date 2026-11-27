import Link from "next/link";
import { forbidden } from "next/navigation";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { getMfaPolicy } from "@/lib/policy";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function SecurityPolicyPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error } = await searchParams;
  const policy = await getMfaPolicy();

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Security policy"
        description="Workspace-wide sign-in policy. Enabling MFA adds a Keycloak required action to every member."
        action={<Link href="/manage" className={buttonClass("outline", "sm")}>Back to admin</Link>}
      />
      {ok ? <Notice tone="success">Security policy updated. Members must re-authenticate on their next sign-in.</Notice> : null}
      {error ? <Notice tone="danger">The security policy could not be updated.</Notice> : null}

      <Card className="max-w-3xl">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4" /> Require multi-factor authentication</CardTitle>
            <Badge tone={policy.scope === "all" ? "success" : policy.scope === "admins" ? "warning" : "outline"}>
              {policy.scope === "all" ? "All members" : policy.scope === "admins" ? "Admins only" : "Optional"}
            </Badge>
          </div>
          <CardDescription>
            Users without a configured authenticator get Keycloak&apos;s <span className="font-mono">CONFIGURE_TOTP</span> action.
            Once enrolled, the conditional 2FA flow challenges them at sign-in.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {policy.mfaRequired ? (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <p>Enforced at Keycloak. A user cannot get a usable SSO token without enrolling and completing an authenticator after this change.</p>
            </div>
          ) : null}
          <form method="post" action="/api/admin/policy/mfa" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="csrf" value={session.csrfToken} />
            <div>
              <label htmlFor="mfa-scope" className="mb-1 block text-xs font-medium">Require MFA for</label>
              <select id="mfa-scope" name="scope" defaultValue={policy.scope} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm">
                <option value="off">No one (optional)</option>
                <option value="admins">Workspace admins</option>
                <option value="all">All members</option>
              </select>
            </div>
            <SubmitButton variant="outline">Save policy</SubmitButton>
          </form>
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {policy.updatedAt ? `Last changed ${formatDate(policy.updatedAt)}.` : "No explicit policy has been saved yet."}
            {" "}For a large directory, the required-action update should run as a background job; the current endpoint applies it in batches.
          </p>
        </CardContent>
      </Card>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
