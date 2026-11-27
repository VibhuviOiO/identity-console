import Link from "next/link";
import { forbidden } from "next/navigation";
import { Github, Globe2, KeyRound, Link2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { issuer } from "@/lib/env";
import { listIdentityProviders } from "@/lib/keycloak-admin";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

const PROVIDERS = [
  { alias: "google", name: "Google", icon: Globe2, description: "Google Workspace / Gmail sign-in" },
  { alias: "github", name: "GitHub", icon: Github, description: "GitHub organisation sign-in" },
  { alias: "microsoft", name: "Microsoft", icon: KeyRound, description: "Microsoft Entra ID / Outlook" },
];

export default async function SocialLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error } = await searchParams;
  const configured = new Map((await listIdentityProviders()).map((provider) => [provider.alias, provider]));

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Social login"
        description="Let people sign in with Google, GitHub or Microsoft. Client IDs and secrets stay in Keycloak; the Account Center never exposes them."
        action={<Link href="/manage" className={buttonClass("outline", "sm")}>Back to admin</Link>}
      />
      {ok ? <Notice tone="success">Identity provider saved.</Notice> : null}
      {error ? <Notice tone="danger">The identity provider could not be saved.</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {PROVIDERS.map((provider) => {
          const current = configured.get(provider.alias);
          const Icon = provider.icon;
          return (
            <Card key={provider.alias}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <span className="grid size-10 place-items-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary-strong)]"><Icon className="size-5" /></span>
                  <Badge tone={current?.enabled ? "success" : "outline"}>{current?.enabled ? "Enabled" : "Not configured"}</Badge>
                </div>
                <CardTitle className="mt-3">{provider.name}</CardTitle>
                <CardDescription>{provider.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <form method="post" action="/api/admin/idp" className="space-y-3">
                  <input type="hidden" name="csrf" value={session.csrfToken} />
                  <input type="hidden" name="alias" value={provider.alias} />
                  <div>
                    <Label htmlFor={`${provider.alias}-client`}>Client ID</Label>
                    <Input id={`${provider.alias}-client`} name="clientId" required maxLength={300} defaultValue={current?.config?.clientId || ""} />
                  </div>
                  <div>
                    <Label htmlFor={`${provider.alias}-secret`}>Client secret</Label>
                    <Input id={`${provider.alias}-secret`} name="clientSecret" type="password" maxLength={500} placeholder={current ? "Leave empty to keep current" : "Client secret"} />
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" name="enabled" defaultChecked={current?.enabled ?? false} className="size-3.5 accent-[var(--primary)]" />
                    Enable this provider
                  </label>
                  <SubmitButton variant="outline">Save {provider.name}</SubmitButton>
                </form>
                <p className="mt-3 flex items-start gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                  <Link2 className="mt-0.5 size-3.5 shrink-0" />
                  Callback: <code className="break-all">{issuer()}/broker/{provider.alias}/endpoint</code>
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-4 text-[11px] text-[var(--muted-foreground)]">
        Create the OAuth app in the provider console and paste its client ID/secret here. The provider must allow the
        callback URL shown above. Changing this setting is audited.
      </p>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
