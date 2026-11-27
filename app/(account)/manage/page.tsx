import Link from "next/link";
import { forbidden } from "next/navigation";
import { KeyRound, ScrollText, ShieldCheck, UsersRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { adminMatrixPage, userName } from "@/lib/keycloak-admin";
import { appDefinitions } from "@/lib/apps";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { requireSession } from "@/lib/require-session";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; cursor?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error, cursor } = await searchParams;
  const apps = await appDefinitions();
  let rows: Awaited<ReturnType<typeof adminMatrixPage>>["rows"] = [];
  let nextCursor: string | null = null;
  let apiError = "";
  try {
    const page = await adminMatrixPage(25, cursor);
    rows = page.rows;
    nextCursor = page.nextCursor;
  } catch {
    apiError = "The Admin API is unavailable. Check ADMIN_CLIENT_* and the kc-admin-api scope.";
  }

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="People & app access"
        description="Grant or revoke viewer access per app, and send password-reset e-mails. Every action is audited."
        action={<Link href="/manage/audit" className={buttonClass("outline", "sm")}><ScrollText className="size-4" /> Audit log</Link>}
      />
      {ok ? <Notice tone="success">{ok === "reset" ? "Password reset e-mail sent." : ok === "mfa-reset" ? "MFA credentials removed. The user must enrol again if policy requires it." : ok === "role" ? "Workspace role updated." : ok === "deleted" ? "User deleted from Keycloak and this workspace." : ok === "disabled" ? "User disabled and sessions revoked." : ok === "enabled" ? "User enabled." : ok === "invite" ? "Invitation sent. The user must set a password and verify the e-mail." : "App access updated."}</Notice> : null}
      {error ? <Notice tone="danger">{error === "exists" ? "A user with that e-mail already exists." : "The admin action could not be completed."}</Notice> : null}
      {apiError ? <Notice tone="danger">{apiError}</Notice> : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat icon={<UsersRound className="size-4" />} label="People" value={String(rows.length)} />
        <Stat icon={<ShieldCheck className="size-4" />} label="MFA enabled" value={String(rows.filter((row) => row.mfa).length)} />
        <Stat icon={<KeyRound className="size-4" />} label="Apps" value={String(apps.length)} />
      </div>

      <Card className="mb-4 border-blue-100 bg-blue-50/40">
        <CardHeader>
          <CardTitle>Invite a person</CardTitle>
          <CardDescription>
            Creates the Keycloak account, sends a set-password + verify-email link, and assigns the selected apps.
            Only an existing admin can make another admin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" action="/api/admin/invite" className="space-y-4">
            <input type="hidden" name="csrf" value={session.csrfToken} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="invite-first">First name</Label>
                <Input id="invite-first" name="firstName" required maxLength={80} autoComplete="off" />
              </div>
              <div>
                <Label htmlFor="invite-last">Last name</Label>
                <Input id="invite-last" name="lastName" required maxLength={80} autoComplete="off" />
              </div>
            </div>
            <div>
              <Label htmlFor="invite-email">E-mail</Label>
              <Input id="invite-email" name="email" type="email" required maxLength={254} autoComplete="off" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-[var(--muted-foreground)]">Apps:</span>
              {apps.map((app) => (
                <label key={app.id} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white px-2.5 py-1.5 text-xs">
                  <input type="checkbox" name="apps" value={app.id} className="size-3.5 accent-[var(--primary)]" />
                  {app.name}
                </label>
              ))}
            </div>
            <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <input type="checkbox" name="admin" className="mt-0.5 size-3.5 accent-amber-600" />
              <span><strong>Workspace admin.</strong> Can invite people, change app access and send password resets.</span>
            </label>
            <SubmitButton>Send invitation</SubmitButton>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Workspace members</CardTitle>
          <CardDescription>Changes apply on the user's next sign-in. Revoking viewer access does not remove an admin role.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {rows.map(({ user, access, mfa, admin, role }) => (
            <div key={user.id} className="rounded-xl border border-[var(--border)] p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold">{userName(user)}</p>
                    {mfa ? <Badge tone="success">MFA</Badge> : <Badge tone="warning">No MFA</Badge>}
                    <Badge tone="default">{role}</Badge>
                    {!user.enabled ? <Badge tone="danger">Disabled</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{user.email || user.username}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">Created {formatDate(user.createdTimestamp)}</p>
                </div>

                <form method="post" action="/api/admin/access" className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="csrf" value={session.csrfToken} />
                  <input type="hidden" name="userId" value={user.id} />
                  {apps.map((app) => (
                    <label key={app.id} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs">
                      <input type="checkbox" name="apps" value={app.id} defaultChecked={access[app.id]} className="size-3.5 accent-[var(--primary)]" />
                      {app.name}
                    </label>
                  ))}
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                    <input type="checkbox" name="admin" value="on" defaultChecked={admin} className="size-3.5 accent-amber-600" />
                    Admin
                  </label>
                  <SubmitButton variant="outline">Save access</SubmitButton>
                </form>

                <ConfirmDialog
                  trigger="Send reset"
                  title={`Send a password reset to ${user.email || user.username}?`}
                  description="The user receives an e-mail with a 3-day reset link. The current password is not changed until the link is used."
                  action="/api/admin/reset"
                  csrf={session.csrfToken}
                  fields={[{ name: "userId", value: user.id }]}
                  confirmLabel="Send reset e-mail"
                  variant="outline"
                />
                <ConfirmDialog
                  trigger="Reset MFA"
                  title={`Reset MFA for ${userName(user)}?`}
                  description="This removes TOTP/WebAuthn credentials. The user must enrol again if MFA is required. Use this when an admin loses their authenticator."
                  action="/api/admin/reset-mfa"
                  csrf={session.csrfToken}
                  fields={[{ name: "userId", value: user.id }]}
                  confirmLabel="Reset MFA"
                />
                {user.id !== session.userId ? (
                  <>
                    <form method="post" action="/api/admin/user" className="flex items-center gap-1">
                      <input type="hidden" name="csrf" value={session.csrfToken} />
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="action" value="role" />
                      <select name="role" defaultValue={role} className="h-8 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 text-xs">
                        <option value="member">member</option>
                        <option value="admin">admin</option>
                        <option value="owner">owner</option>
                      </select>
                      <button className={buttonClass("outline", "sm")} type="submit">Role</button>
                    </form>
                    <form method="post" action="/api/admin/user">
                      <input type="hidden" name="csrf" value={session.csrfToken} />
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="action" value={user.enabled ? "disable" : "enable"} />
                      <button className={buttonClass("outline", "sm")} type="submit">{user.enabled ? "Disable" : "Enable"}</button>
                    </form>
                    <ConfirmDialog
                      trigger="Delete"
                      title={`Delete ${userName(user)}?`}
                      description="Deletes the Keycloak account, workspace membership, sessions and pending access requests. Audit history is retained. This cannot be undone."
                      action="/api/admin/user"
                      csrf={session.csrfToken}
                      fields={[{ name: "userId", value: user.id }, { name: "action", value: "delete" }]}
                      confirmLabel="Delete user"
                    />
                  </>
                ) : null}
              </div>
            </div>
          ))}
          {rows.length === 0 && !apiError ? <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">No users found.</p> : null}
        </CardContent>
      </Card>

      <div className="mt-4 flex justify-between text-xs">
        <Link href="/manage" className="text-[var(--primary)] underline">Newest</Link>
        {nextCursor ? <Link href={`/manage?cursor=${encodeURIComponent(nextCursor)}`} className="text-[var(--primary)] underline">Next page</Link> : null}
      </div>

      <p className="mt-4 text-[11px] text-[var(--muted-foreground)]">
        Admin actions are written to the durable audit table with actor, target, IP and user agent. This starter does not
        implement approvals, SCIM or fine-grained delegated administration.
      </p>
    </>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card><CardContent className="flex items-center gap-3 p-4">
      <span className="grid size-9 place-items-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary-strong)]">{icon}</span>
      <div><p className="text-[11px] uppercase tracking-wide text-[var(--muted-foreground)]">{label}</p><p className="text-lg font-semibold">{value}</p></div>
    </CardContent></Card>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
