import { AppWindow, ExternalLink, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton } from "@/components/submit-button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/page-header";
import { appDefinitions, canAccess } from "@/lib/apps";
import { listConsents } from "@/lib/keycloak-admin";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ConnectedAppsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  const { ok, error } = await searchParams;
  const available = (await appDefinitions()).filter((app) => !canAccess(session.claims, app.clientId));
  let consents: Awaited<ReturnType<typeof listConsents>> = [];
  let apiError = "";
  try {
    consents = await listConsents(session.userId);
  } catch {
    apiError = "Could not load connected apps from Keycloak. Check the Admin API service-account roles.";
  }

  return (
    <>
      <PageHeader eyebrow="Account" title="Connected apps" description="Apps and scopes you have authorised. Revoke anything you no longer use." />
      {ok ? <Notice tone="success">{ok === "requested" ? "Access requested. An admin will review it." : ok === "already" ? "You already have access to that app." : "Access revoked."}</Notice> : null}
      {error ? <Notice tone="danger">The app consent could not be revoked.</Notice> : null}
      {apiError ? <Notice tone="danger">{apiError}</Notice> : null}

      {consents.length ? (
        <div className="space-y-3">
          {consents.map((consent) => (
            <Card key={consent.clientId}>
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="grid size-11 place-items-center rounded-xl bg-[var(--muted)] text-sm font-semibold">
                    {(consent.clientName || consent.clientId).slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold">{consent.clientName || consent.clientId}</h2>
                      <Badge tone="outline">Authorised</Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                      Client ID: <span className="font-mono">{consent.clientId}</span>
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                      Access since {formatDate(consent.createdDate)} · Last used {formatDate(consent.lastUpdatedDate)}
                    </p>
                    {consent.scopes?.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {consent.scopes.slice(0, 10).map((scope) => <Badge key={scope} tone="outline">{scope}</Badge>)}
                      </div>
                    ) : null}
                  </div>
                </div>
                <ConfirmDialog
                  trigger="Revoke access"
                  title={`Revoke ${consent.clientName || consent.clientId}?`}
                  description="The app will ask for consent again the next time it needs access. The app account itself is not deleted."
                  action="/api/account/consents/revoke"
                  csrf={session.csrfToken}
                  fields={[{ name: "clientId", value: consent.clientId }]}
                  confirmLabel="Revoke access"
                />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-[var(--muted)]"><AppWindow className="size-5 text-[var(--muted-foreground)]" /></span>
            <div>
              <p className="font-medium">No connected apps</p>
              <p className="mt-1 text-sm text-[var(--muted-foreground)]">Apps appear here after they receive consent to your account.</p>
            </div>
            <a href={process.env.RUNDECK_URL || "http://rundeck.regulsoft.com:8088"} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>
              Open Rundeck <ExternalLink className="size-3" />
            </a>
          </CardContent>
        </Card>
      )}

      {available.length ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><AppWindow className="size-4" /> Request access</CardTitle>
            <CardDescription>Ask an admin for an app you do not have yet. Approval grants the viewer role.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {available.map((app) => (
              <form key={app.id} method="post" action="/api/account/access-request">
                <input type="hidden" name="csrf" value={session.csrfToken} />
                <input type="hidden" name="clientId" value={app.clientId} />
                <SubmitButton variant="outline">Request {app.name}</SubmitButton>
              </form>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <p className="mt-4 flex items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
        <ShieldCheck className="size-3.5" /> Consent data is read from Keycloak; revocations are server-side.
      </p>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
