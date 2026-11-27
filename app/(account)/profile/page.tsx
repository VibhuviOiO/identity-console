import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { requireSession } from "@/lib/require-session";
import { getUser } from "@/lib/keycloak-admin";
import { workspaceName } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  const user = await getUser(session.userId);
  const { ok, error } = await searchParams;

  return (
    <>
      <PageHeader eyebrow="Account" title="Profile" description="Your name and e-mail are shared with the apps in this workspace." />
      {ok ? <Notice tone="success">Profile updated.</Notice> : null}
      {error ? <Notice tone="danger">Could not update the profile. Check the fields and try again.</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Personal information</CardTitle>
            <CardDescription>Changes go through the server-side Admin API; no admin secret reaches the browser.</CardDescription>
          </CardHeader>
          <CardContent>
            <form method="post" action="/api/account/profile" className="space-y-4">
              <input type="hidden" name="csrf" value={session.csrfToken} />
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="firstName">First name</Label>
                  <Input id="firstName" name="firstName" defaultValue={user.firstName || ""} maxLength={80} required autoComplete="given-name" />
                </div>
                <div>
                  <Label htmlFor="lastName">Last name</Label>
                  <Input id="lastName" name="lastName" defaultValue={user.lastName || ""} maxLength={80} required autoComplete="family-name" />
                </div>
              </div>
              <div>
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" name="email" type="email" defaultValue={user.email || ""} maxLength={254} required autoComplete="email" />
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">Changing the e-mail may require verification by your administrator.</p>
              </div>
              <SubmitButton>Save changes</SubmitButton>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Account details</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Row label="Username" value={user.username || "—"} />
            <Row label="Email verified" value={<Badge tone={user.emailVerified ? "success" : "warning"}>{user.emailVerified ? "Yes" : "No"}</Badge>} />
            <Row label="User ID" value={<span className="font-mono text-xs">{user.id.slice(0, 12)}…</span>} />
            <Row label="Workspace" value={workspaceName()} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3 last:border-0 last:pb-0">
    <span className="text-[var(--muted-foreground)]">{label}</span>
    <span className="text-right text-xs font-medium">{value}</span>
  </div>;
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
