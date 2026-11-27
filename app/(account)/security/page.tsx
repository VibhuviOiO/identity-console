import { KeyRound, Laptop, MapPin, ShieldCheck, ShieldQuestion } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { listCredentials, listSessions, type KeycloakSession } from "@/lib/keycloak-admin";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function SecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  const { ok, error } = await searchParams;
  let sessions: KeycloakSession[] = [];
  let mfa = false;
  let apiError = "";
  try {
    [sessions] = await Promise.all([listSessions(session.userId)]);
    const credentials = await listCredentials(session.userId);
    mfa = credentials.some((credential) => credential.type === "otp" || credential.type === "webauthn");
  } catch {
    apiError = "The Keycloak Admin API is unavailable. Check the service-account configuration.";
  }

  return (
    <>
      <PageHeader eyebrow="Account" title="Security" description="Password, multi-factor authentication and the devices signed in to your account." />
      {ok ? <Notice tone="success">{ok === "reset" ? "Password reset e-mail sent." : ok === "mfa" ? "MFA setup e-mail sent." : "Security setting updated."}</Notice> : null}
      {error ? <Notice tone="danger">The security action could not be completed.</Notice> : null}
      {apiError ? <Notice tone="danger">{apiError}</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><KeyRound className="size-4" /> Password</CardTitle>
            <CardDescription>We send a reset link; we never show or store your password.</CardDescription>
          </CardHeader>
          <CardContent>
            <form method="post" action="/api/account/password-reset">
              <input type="hidden" name="csrf" value={session.csrfToken} />
              <SubmitButton variant="outline">Send password reset e-mail</SubmitButton>
            </form>
            <p className="mt-3 text-[11px] text-[var(--muted-foreground)]">The link expires in 3 days. The e-mail is sent through the realm SMTP settings.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4" /> Multi-factor authentication</CardTitle>
            <CardDescription>Additional verification for your account.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className={`grid size-10 place-items-center rounded-xl ${mfa ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                {mfa ? <ShieldCheck className="size-5" /> : <ShieldQuestion className="size-5" />}
              </span>
              <div>
                <p className="text-sm font-medium">{mfa ? "MFA is configured" : "MFA is not configured"}</p>
                <p className="text-xs text-[var(--muted-foreground)]">{mfa ? "TOTP or passkey found on this account." : "Ask your administrator for a TOTP/passkey setup link."}</p>
              </div>
            </div>
            <Badge tone={mfa ? "success" : "warning"}>{mfa ? "On" : "Off"}</Badge>
            </div>
            <a href="/api/auth/login?action=CONFIGURE_TOTP&returnTo=/security" className={buttonClass("outline", "default")}>
              {mfa ? "Add another authenticator" : "Set up authenticator app"}
            </a>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              Opens Keycloak in this session. No e-mail is sent for this step.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Laptop className="size-4" /> Sessions and devices</CardTitle>
          <CardDescription>Revoke a session you do not recognise. Your current session is marked.</CardDescription>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="py-4 text-sm text-[var(--muted-foreground)]">No active sessions were returned.</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {sessions.map((item) => {
                const current = item.id === session.sid;
                return (
                  <div key={item.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <span className="grid size-9 place-items-center rounded-xl bg-[var(--muted)]"><Laptop className="size-4" /></span>
                      <div>
                        <p className="text-sm font-medium">
                          {current ? "This device" : "Signed-in device"}
                          {current ? <Badge tone="success" className="ml-2">Current</Badge> : null}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                          <span className="inline-flex items-center gap-1"><MapPin className="size-3" /> {item.ipAddress || "IP unavailable"}</span>
                          <span>Started {formatDate(item.start)}</span>
                          <span>Last active {formatDate(item.lastAccess)}</span>
                        </p>
                      </div>
                    </div>
                    {!current ? (
                      <ConfirmDialog
                        trigger="Revoke"
                        title="Revoke this session?"
                        description="The user will need to sign in again on that device. This cannot be undone."
                        action="/api/account/sessions/revoke"
                        csrf={session.csrfToken}
                        fields={[{ name: "sessionId", value: item.id }]}
                        confirmLabel="Revoke session"
                      />
                    ) : (
                      <span className="text-[11px] text-[var(--muted-foreground)]">Manage from sign-out</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <p className="mt-4 text-[11px] text-[var(--muted-foreground)]">
        Session data comes from the Keycloak Admin API. Revoking the current session is intentionally disabled here; use
        <span className="mx-1 font-medium">Sign out</span> for that.
      </p>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
