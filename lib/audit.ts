import "server-only";
import { execute, query } from "./db";
import { currentWorkspaceId } from "./workspace";

export type AuditInput = {
  actorId?: string | null;
  actorEmail?: string | null;
  targetId?: string | null;
  targetEmail?: string | null;
  action: string;
  result: "ok" | "denied" | "error";
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
};

export type AuditEvent = {
  id: number | string;
  actor_id: string | null;
  actor_email: string | null;
  target_id: string | null;
  target_email: string | null;
  action: string;
  result: string;
  ip: string | null;
  user_agent: string | null;
  metadata_json: string | null;
  created_at: number;
};

export async function recordAudit(input: AuditInput): Promise<void> {
  await execute(
    `INSERT INTO audit_events
      (actor_id, actor_email, target_id, target_email, action, result, ip, user_agent, metadata_json, created_at, workspace_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.actorId ?? null,
      input.actorEmail ?? null,
      input.targetId ?? null,
      input.targetEmail ?? null,
      input.action,
      input.result,
      input.ip ?? null,
      input.userAgent ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null,
      Date.now(),
      currentWorkspaceId(),
    ],
  );
}

export type AuditCursor = { createdAt: number; id: number | string };

export type AuditPage = {
  events: AuditEvent[];
  nextCursor: string | null;
};

export function encodeAuditCursor(event: AuditEvent): string {
  return Buffer.from(`${event.created_at}:${event.id}`, "utf8").toString("base64url");
}

export function decodeAuditCursor(value: string | undefined): AuditCursor | null {
  if (!value) return null;
  try {
    const [createdAt, id] = Buffer.from(value, "base64url").toString("utf8").split(":");
    if (!createdAt || !id) return null;
    return { createdAt: Number(createdAt), id };
  } catch {
    return null;
  }
}

export async function listAuditPage(limit = 50, cursor?: string): Promise<AuditPage> {
  const decoded = decodeAuditCursor(cursor);
  const rows = decoded
    ? await query<AuditEvent>(
        `SELECT * FROM audit_events
         WHERE workspace_id = ?
           AND (created_at < ? OR (created_at = ? AND id < ?))
         ORDER BY created_at DESC, id DESC LIMIT ?`,
        [currentWorkspaceId(), decoded.createdAt, decoded.createdAt, decoded.id, limit],
      )
    : await query<AuditEvent>(
        "SELECT * FROM audit_events WHERE workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
        [currentWorkspaceId(), limit],
      );
  return {
    events: rows,
    nextCursor: rows.length === limit ? encodeAuditCursor(rows[rows.length - 1]) : null,
  };
}

export async function listAudit(limit = 50): Promise<AuditEvent[]> {
  return (await listAuditPage(limit)).events;
}

export function auditRetentionDays(): number {
  const raw = Number(process.env.AUDIT_RETENTION_DAYS || 365);
  if (!Number.isFinite(raw)) return 365;
  return Math.min(3650, Math.max(30, Math.floor(raw)));
}

export async function purgeAuditOlderThan(days = auditRetentionDays()): Promise<{ removed: number; cutoff: number }> {
  const cutoff = Date.now() - days * 86_400_000;
  const rows = await query<{ count: number | string }>(
    "SELECT COUNT(*) AS count FROM audit_events WHERE workspace_id = ? AND created_at < ?",
    [currentWorkspaceId(), cutoff],
  );
  const removed = Number(rows[0]?.count || 0);
  if (removed > 0) {
    await execute(
      "DELETE FROM audit_events WHERE workspace_id = ? AND created_at < ?",
      [currentWorkspaceId(), cutoff],
    );
  }
  return { removed, cutoff };
}
