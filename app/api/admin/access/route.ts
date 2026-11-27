import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { appDefinitions } from "@/lib/apps";
import { isWorkspaceAdmin, isWorkspaceMember } from "@/lib/workspace";
import { getUser, setAppAccess, setClientRole } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    if (!(await isWorkspaceAdmin(session))) throw new HttpError(403, "Admin access required");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const userId = stringField(form, "userId", 200);
    if (!userId) throw new HttpError(400, "Missing user");
    const ip = getIp(request);
    const limit = await rateLimit(`admin:access:${ip}:${session.userId}`, 30, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many admin actions" }, { status: 429 });

    const target = await getUser(userId);
    if (!(await isWorkspaceMember(target.id))) throw new HttpError(403, "Target is outside this workspace");
    const requested = new Set(form.getAll("apps").map((value) => String(value)));
    const apps = await appDefinitions();
    for (const app of apps) {
      await setAppAccess(userId, app, requested.has(app.id));
    }
    await setClientRole(userId, "regulsoft-account", "admin", form.get("admin") === "on");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: target.id,
      targetEmail: target.email || target.username || null,
      action: "admin.access.update",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { apps: apps.filter((app) => requested.has(app.id)).map((app) => app.id), admin: form.get("admin") === "on" },
    });
    return redirectTo("/manage?ok=access");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Admin access update failed", error);
    return redirectTo("/manage?error=1");
  }
}
