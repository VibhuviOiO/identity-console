import Link from "next/link";
import { forbidden } from "next/navigation";
import { UsersRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { listGroupMembers, listGroups, listUsers, userName, type KeycloakGroup, type KeycloakUser } from "@/lib/keycloak-admin";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error } = await searchParams;
  const [groups, users] = await Promise.all([listGroups(), listUsers()]);
  const membersByGroup = new Map<string, KeycloakUser[]>();
  for (const group of groups) {
    membersByGroup.set(group.id, await listGroupMembers(group.id));
  }

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Groups"
        description="Groups carry Keycloak roles. Put a person in a product group and they get that product on their next sign-in."
        action={<Link href="/manage" className={buttonClass("outline", "sm")}>People &amp; access</Link>}
      />
      {ok ? <Notice tone="success">{ok === "created" ? "Group created." : "Group membership updated."}</Notice> : null}
      {error ? <Notice tone="danger">The group change could not be completed.</Notice> : null}

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Create a group</CardTitle>
          <CardDescription>Use it for app access, teams or an approval boundary later.</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" action="/api/admin/groups" className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="csrf" value={session.csrfToken} />
            <div className="flex-1">
              <Label htmlFor="group-name">Group name</Label>
              <Input id="group-name" name="name" required maxLength={80} placeholder="support-engineers" />
            </div>
            <SubmitButton>Create group</SubmitButton>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {groups.map((group) => {
          const members = membersByGroup.get(group.id) || [];
          const memberIds = new Set(members.map((user) => user.id));
          const candidates = users.filter((user) => !memberIds.has(user.id));
          return (
            <Card key={group.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2"><UsersRound className="size-4" /> {group.name}</CardTitle>
                  <Badge tone="outline">{members.length} members</Badge>
                </div>
                <CardDescription>{group.path || group.name}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {members.length ? members.map((user) => (
                    <form key={user.id} method="post" action="/api/admin/groups/members" className="inline-flex">
                      <input type="hidden" name="csrf" value={session.csrfToken} />
                      <input type="hidden" name="groupId" value={group.id} />
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="action" value="remove" />
                      <button type="submit" className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-white px-2.5 py-1 text-xs hover:border-red-200 hover:bg-red-50 hover:text-red-700" title="Remove from group">
                        {userName(user)} <span aria-hidden>×</span>
                      </button>
                    </form>
                  )) : <p className="text-sm text-[var(--muted-foreground)]">No members yet.</p>}
                </div>
                {candidates.length ? (
                  <form method="post" action="/api/admin/groups/members" className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input type="hidden" name="csrf" value={session.csrfToken} />
                    <input type="hidden" name="groupId" value={group.id} />
                    <input type="hidden" name="action" value="add" />
                    <select name="userId" required className="h-10 rounded-lg border border-[var(--border)] bg-white px-3 text-sm">
                      <option value="">Add a person…</option>
                      {candidates.map((user) => <option key={user.id} value={user.id}>{userName(user)} ({user.email || user.username})</option>)}
                    </select>
                    <SubmitButton variant="outline">Add to group</SubmitButton>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-4 text-[11px] text-[var(--muted-foreground)]">
        Group roles are configured in Keycloak. The generated groups map to app viewer roles; the admins group maps to
        admin roles on every app. Removing a direct role does not remove a group-derived role.
      </p>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
