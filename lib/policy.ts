import "server-only";
import { execute, query } from "./db";

const workspaceId = process.env.WORKSPACE_ID || "default";

export type MfaScope = "off" | "admins" | "all";

export type MfaPolicy = {
  scope: MfaScope;
  mfaRequired: boolean;
  updatedAt: number | null;
  updatedBy: string | null;
};

function normalize(value: string | null | undefined): MfaScope {
  return value === "all" || value === "admins" ? value : "off";
}

export async function getMfaPolicy(): Promise<MfaPolicy> {
  const rows = await query<{ mfa_required: number; mfa_scope: string | null; updated_at: number; updated_by: string | null }>(
    "SELECT mfa_required, mfa_scope, updated_at, updated_by FROM security_policies WHERE workspace_id = ?",
    [workspaceId],
  );
  if (!rows[0]) {
    await execute(
      "INSERT INTO security_policies (workspace_id, mfa_required, mfa_scope, updated_at, updated_by) VALUES (?, 0, 'off', ?, ?) ON CONFLICT DO NOTHING",
      [workspaceId, Date.now(), null],
    );
    return { scope: "off", mfaRequired: false, updatedAt: null, updatedBy: null };
  }
  const scope = normalize(rows[0].mfa_scope);
  return {
    scope,
    mfaRequired: scope !== "off",
    updatedAt: Number(rows[0].updated_at),
    updatedBy: rows[0].updated_by,
  };
}

export async function setMfaPolicy(scope: MfaScope, actor: string): Promise<void> {
  await execute(
    `INSERT INTO security_policies (workspace_id, mfa_required, mfa_scope, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (workspace_id) DO UPDATE SET mfa_required = ?, mfa_scope = ?, updated_at = ?, updated_by = ?`,
    [
      workspaceId,
      scope === "off" ? 0 : 1,
      scope,
      Date.now(),
      actor,
      scope === "off" ? 0 : 1,
      scope,
      Date.now(),
      actor,
    ],
  );
}
