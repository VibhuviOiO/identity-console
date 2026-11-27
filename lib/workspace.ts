import "server-only";
import type { Session } from "./session";
import { isAdmin } from "./apps";
import { execute, query } from "./db";

export function currentWorkspaceId(): string {
  return process.env.WORKSPACE_ID || "default";
}

export function currentWorkspaceName(): string {
  return process.env.WORKSPACE_NAME || "Default workspace";
}

export async function ensureWorkspace(): Promise<void> {
  await execute(
    "INSERT INTO workspaces (id, name, status, created_at) VALUES (?, ?, 'active', ?) ON CONFLICT (id) DO NOTHING",
    [currentWorkspaceId(), currentWorkspaceName(), Date.now()],
  );
}

export async function workspaceRole(userId: string): Promise<string | null> {
  const rows = await query<{ role: string }>(
    "SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?",
    [currentWorkspaceId(), userId],
  );
  return rows[0]?.role || null;
}

export async function isWorkspaceMember(userId: string): Promise<boolean> {
  return (await workspaceRole(userId)) !== null;
}

export async function isWorkspaceAdmin(session: Session): Promise<boolean> {
  await ensureWorkspace();
  const role = await workspaceRole(session.userId);
  if (role) return role === "owner" || role === "admin";
  // First time this user is seen in this deployment: a Keycloak realm admin becomes
  // the workspace owner, everyone else becomes a member. Never upgrade an existing member.
  const bootstrapRole = isAdmin(session.claims) ? "owner" : "member";
  await execute(
    "INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
    [currentWorkspaceId(), session.userId, bootstrapRole, Date.now()],
  );
  return bootstrapRole === "owner";
}

export async function addWorkspaceMember(userId: string, role: "member" | "admin" | "owner" = "member"): Promise<void> {
  await ensureWorkspace();
  await execute(
    "INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = excluded.role",
    [currentWorkspaceId(), userId, role, Date.now()],
  );
}

export async function workspaceUserIds(): Promise<Set<string>> {
  const rows = await query<{ user_id: string }>(
    "SELECT user_id FROM workspace_members WHERE workspace_id = ?",
    [currentWorkspaceId()],
  );
  return new Set(rows.map((row) => row.user_id));
}

export async function workspaceAdmins(): Promise<Array<{ user_id: string; role: string }>> {
  return query<{ user_id: string; role: string }>(
    "SELECT user_id, role FROM workspace_members WHERE workspace_id = ? AND role IN ('owner', 'admin') ORDER BY role ASC, user_id ASC",
    [currentWorkspaceId()],
  );
}

export type MemberCursor = { createdAt: number; userId: string };

export function encodeMemberCursor(row: { created_at: number; user_id: string }): string {
  return Buffer.from(`${row.created_at}:${row.user_id}`, "utf8").toString("base64url");
}

export function decodeMemberCursor(value: string | undefined): MemberCursor | null {
  if (!value) return null;
  try {
    const [createdAt, userId] = Buffer.from(value, "base64url").toString("utf8").split(":");
    if (!createdAt || !userId) return null;
    return { createdAt: Number(createdAt), userId };
  } catch {
    return null;
  }
}

export async function workspaceMembersPage(limit = 25, cursor?: string) {
  const decoded = decodeMemberCursor(cursor);
  const rows = decoded
    ? await query<{ user_id: string; role: string; created_at: number }>(
        `SELECT user_id, role, created_at FROM workspace_members
         WHERE workspace_id = ?
           AND (created_at > ? OR (created_at = ? AND user_id > ?))
         ORDER BY created_at ASC, user_id ASC LIMIT ?`,
        [currentWorkspaceId(), decoded.createdAt, decoded.createdAt, decoded.userId, limit],
      )
    : await query<{ user_id: string; role: string; created_at: number }>(
        `SELECT user_id, role, created_at FROM workspace_members
         WHERE workspace_id = ? ORDER BY created_at ASC, user_id ASC LIMIT ?`,
        [currentWorkspaceId(), limit],
      );
  return {
    rows,
    nextCursor: rows.length === limit ? encodeMemberCursor(rows[rows.length - 1]) : null,
  };
}

export async function setWorkspaceRole(userId: string, role: "member" | "admin" | "owner"): Promise<void> {
  await execute(
    "UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?",
    [role, currentWorkspaceId(), userId],
  );
}

export async function removeWorkspaceMember(userId: string): Promise<void> {
  await execute(
    "DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?",
    [currentWorkspaceId(), userId],
  );
}

export async function countWorkspaceOwners(): Promise<number> {
  const rows = await query<{ count: number | string }>(
    "SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id = ? AND role = 'owner'",
    [currentWorkspaceId()],
  );
  return Number(rows[0]?.count || 0);
}

export async function workspaceMemberCount(): Promise<number> {
  const rows = await query<{ count: number | string }>(
    "SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id = ?",
    [currentWorkspaceId()],
  );
  return Number(rows[0]?.count || 0);
}
