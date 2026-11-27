import "server-only";
import { execute, query } from "./db";
import { currentWorkspaceId } from "./workspace";

export type AccessRequest = {
  id: number | string;
  user_id: string;
  user_email: string | null;
  client_id: string;
  status: string;
  created_at: number;
  decided_at: number | null;
  decided_by: string | null;
};

export async function createAccessRequest(input: { userId: string; email: string | null; clientId: string }): Promise<void> {
  await execute(
    `INSERT INTO access_requests (user_id, user_email, client_id, status, created_at)
     VALUES (?, ?, ?, 'pending', ?)
     ON CONFLICT DO NOTHING`,
    [input.userId, input.email, input.clientId, Date.now()],
  );
}

export async function listAccessRequests(status = "pending"): Promise<AccessRequest[]> {
  return query<AccessRequest>(
    "SELECT * FROM access_requests WHERE status = ? AND workspace_id = ? ORDER BY created_at DESC LIMIT 200",
    [status, currentWorkspaceId()],
  );
}

export async function getAccessRequest(id: number): Promise<AccessRequest | undefined> {
  const rows = await query<AccessRequest>(
    "SELECT * FROM access_requests WHERE id = ? AND status = 'pending' AND workspace_id = ?",
    [id, currentWorkspaceId()],
  );
  return rows[0];
}

export async function decideAccessRequest(id: number, actor: string, approved: boolean): Promise<AccessRequest | null> {
  const row = await getAccessRequest(id);
  if (!row) return null;
  await execute(
    "UPDATE access_requests SET status = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'pending'",
    [approved ? "approved" : "denied", Date.now(), actor, id],
  );
  return { ...row, status: approved ? "approved" : "denied", decided_at: Date.now(), decided_by: actor };
}
