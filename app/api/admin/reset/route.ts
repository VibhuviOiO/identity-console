import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin, isWorkspaceMember } from "@/lib/workspace";
import { getUser, sendResetEmail } from "@/lib/keycloak-admin";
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
    const byTarget = await rateLimit(`admin:reset:target:${userId}`, 5, 60_000);
    const byIp = await rateLimit(`admin:reset:ip:${ip}`, 20, 60_000);
    if (!byTarget.ok || !byIp.ok) return Response.json({ error: "Too many reset requests" }, { status: 429 });

    const target = await getUser(userId);
    if (!(await isWorkspaceMember(target.id))) throw new HttpError(403, "Target is outside this workspace");
    await sendResetEmail(userId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: target.id,
      targetEmail: target.email || target.username || null,
      action: "admin.password.reset",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });
    return redirectTo("/manage?ok=reset");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Admin reset failed", error);
    return redirectTo("/manage?error=1");
  }
}
