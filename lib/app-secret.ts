import "server-only";
import { createHash } from "node:crypto";
import { execute, query } from "./db";
import { randomToken } from "./crypto";
import { getApplicationSecret } from "./apps";

const TTL_MS = 10 * 60 * 1000;

function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSecretReveal(clientId: string): Promise<string> {
  await execute("DELETE FROM app_secret_reveals WHERE expires_at < ?", [Date.now()]);
  const token = randomToken(32);
  await execute(
    "INSERT INTO app_secret_reveals (token_hash, client_id, expires_at) VALUES (?, ?, ?)",
    [hash(token), clientId, Date.now() + TTL_MS],
  );
  return token;
}

export async function consumeSecretReveal(token: string): Promise<{ clientId: string; secret: string } | null> {
  const rows = await query<{ client_id: string; expires_at: number; used_at: number | null }>(
    "SELECT client_id, expires_at, used_at FROM app_secret_reveals WHERE token_hash = ?",
    [hash(token)],
  );
  const row = rows[0];
  if (!row || row.used_at || Number(row.expires_at) < Date.now()) return null;
  const secret = await getApplicationSecret(row.client_id);
  if (!secret) return null;
  await execute("UPDATE app_secret_reveals SET used_at = ? WHERE token_hash = ?", [Date.now(), hash(token)]);
  return { clientId: row.client_id, secret };
}
