import "server-only";
import type { JWTPayload } from "jose";
import { firstOwnerEmail } from "./env";
import { listUsers, setClientRole, userHasClientRole } from "./keycloak-admin";
import { recordAudit } from "./audit";

/**
 * One-time bootstrap for a self-service workspace.
 *
 * This only fires when:
 * - FIRST_OWNER_EMAIL is set,
 * - the signed-in e-mail matches exactly,
 * - Keycloak says the e-mail is verified,
 * - and the realm has no admin at all.
 *
 * An invited admin or a seeded Alice always wins; public sign-up can never
 * promote itself over an existing admin.
 */
export async function promoteFirstOwner(claims: JWTPayload): Promise<void> {
  const configured = firstOwnerEmail();
  if (!configured) return;
  if (claims.email_verified !== true) return;
  if (String(claims.email || "").toLowerCase() !== configured) return;
  if (!claims.sub) return;

  const users = await listUsers();
  for (const user of users) {
    if (await userHasClientRole(user.id, "regulsoft-account", "admin")) return;
  }

  await setClientRole(String(claims.sub), "regulsoft-account", "admin", true);
  await recordAudit({
    actorId: String(claims.sub),
    actorEmail: configured,
    targetId: String(claims.sub),
    targetEmail: configured,
    action: "admin.bootstrap.owner",
    result: "ok",
    metadata: { reason: "first verified owner" },
  });
}
