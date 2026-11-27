import Link from "next/link";
import { forbidden } from "next/navigation";
import { ArrowUpRight, Boxes } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { appDefinitions } from "@/lib/apps";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { listUsers, userAppAccess } from "@/lib/keycloak-admin";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function AppCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error } = await searchParams;
  const apps = await appDefinitions();
  const users = await listUsers();
  const counts: Record<string, number> = {};
  for (const app of apps) {
    counts[app.id] = 0;
    for (const user of users) {
      if (await userAppAccess(user.id, app)) counts[app.id] += 1;
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Applications"
        description="Applications are Keycloak OIDC clients. Assign people from People & access; the app must enforce the same role."
        action={<Link href="/manage" className={buttonClass("outline", "sm")}>Assign access</Link>}
      />
      {ok ? <Notice tone="success">{ok === "saml" ? "SAML application created. Configure its ACS and metadata in Keycloak." : "Application created. Assign access from People &amp; access."}</Notice> : null}
      {error ? <Notice tone="danger">The application could not be created.</Notice> : null}

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Create an OIDC application</CardTitle>
          <CardDescription>
            Creates a public PKCE client in Keycloak and adds it to this catalog. Server-side confidential clients
            can be created in Keycloak, then added as a preset.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" action="/api/admin/apps" className="space-y-4">
            <input type="hidden" name="csrf" value={session.csrfToken} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div><Label htmlFor="app-name">Name</Label><Input id="app-name" name="name" required maxLength={80} placeholder="Payments console" /></div>
              <div><Label htmlFor="app-client">Client ID</Label><Input id="app-client" name="clientId" required maxLength={64} placeholder="payments-console" pattern="[a-z0-9][a-z0-9-]{1,62}" /></div>
            </div>
            <div>
              <Label htmlFor="app-type">Type</Label>
              <select id="app-type" name="type" className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm">
                <option value="public">Public OIDC (PKCE)</option>
                <option value="confidential">Confidential OIDC (client secret)</option>
                <option value="saml">SAML 2.0</option>
              </select>
              <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">Confidential secrets are shown once after creation. SAML ACS defaults to the base URL.</p>
            </div>
            <div><Label htmlFor="app-url">Base URL</Label><Input id="app-url" name="baseUrl" type="url" required maxLength={500} placeholder="https://payments.example.com" /></div>
            <div><Label htmlFor="app-description">Description</Label><Input id="app-description" name="description" maxLength={200} placeholder="Internal payments console" /></div>
            <SubmitButton>Create application</SubmitButton>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {apps.map((app) => (
          <Card key={app.id}>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <span className={`grid size-11 place-items-center rounded-xl bg-gradient-to-br text-lg font-bold ${app.accent}`}>{app.initial}</span>
                <Badge tone="success">OIDC</Badge>
              </div>
              <CardTitle className="mt-3 flex items-center gap-2"><Boxes className="size-4" /> {app.name}</CardTitle>
              <CardDescription>{app.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-foreground)]">Assigned</span>
                <span className="font-semibold">{counts[app.id]} / {users.length}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-foreground)]">Client ID</span>
                <span className="font-mono">{app.clientId}</span>
              </div>
              <a href={app.href} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm", "w-full justify-between")}>
                Open app <ArrowUpRight className="size-3.5" />
              </a>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="mt-4 border-blue-100 bg-blue-50/60">
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium">Need another application?</p>
            <p className="text-xs text-[var(--muted-foreground)]">
              Add an OIDC client in Keycloak (or a generator preset), then give it a name and roles in the account center.
            </p>
          </div>
          <Link href="/manage/groups" className={buttonClass("outline", "sm")}>Manage groups</Link>
        </CardContent>
      </Card>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
