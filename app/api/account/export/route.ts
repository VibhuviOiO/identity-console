import { getSession } from "@/lib/session";
import { appDefinitions } from "@/lib/apps";
import { query } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { getUser, listSessions, userAppAccess } from "@/lib/keycloak-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });
  const [user, sessions, apps] = await Promise.all([
    getUser(session.userId),
    listSessions(session.userId).catch(() => []),
    appDefinitions(),
  ]);
  const access = [];
  for (const app of apps) access.push({ app: app.id, name: app.name, access: await userAppAccess(session.userId, app) });
  const audit = await query(
    `SELECT action, result, target_id, target_email, created_at
     FROM audit_events
     WHERE workspace_id = ? AND (actor_id = ? OR target_id = ?)
     ORDER BY created_at DESC LIMIT 1000`,
    [process.env.WORKSPACE_ID || "default", session.userId, session.userId],
  );
  const requests = await query(
    `SELECT client_id, status, created_at, decided_at
     FROM access_requests WHERE workspace_id = ? AND user_id = ?
     ORDER BY created_at DESC LIMIT 1000`,
    [process.env.WORKSPACE_ID || "default", session.userId],
  );
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "account.data.export",
    result: "ok",
    metadata: { sessions: sessions.length, apps: apps.length },
  });
  const body = {
    exportedAt: new Date().toISOString(),
    workspace: process.env.WORKSPACE_ID || "default",
    profile: {
      id: user.id, username: user.username, email: user.email,
      firstName: user.firstName, lastName: user.lastName,
      emailVerified: user.emailVerified, enabled: user.enabled,
      createdTimestamp: user.createdTimestamp,
    },
    sessions: sessions.map((item) => ({ id: item.id, ipAddress: item.ipAddress, start: item.start, lastAccess: item.lastAccess, clients: item.clients })),
    appAccess: access,
    audit,
    accessRequests: requests,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="my-data-${session.userId}.json"`,
      "cache-control": "no-store",
    },
  });
}
