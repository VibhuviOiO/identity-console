import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { createGroup } from "@/lib/keycloak-admin";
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
    const ip = getIp(request);
    const limit = await rateLimit(`admin:group:${ip}:${session.userId}`, 20, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many group changes" }, { status: 429 });

    const name = stringField(form, "name", 80);
    if (!name || !/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{1,79}$/.test(name)) {
      throw new HttpError(400, "Use 2-80 letters, digits, spaces, dots, dashes or underscores");
    }
    const group = await createGroup(name);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: group.id,
      action: "admin.group.create",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { name },
    });
    return redirectTo("/manage/groups?ok=created");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Group create failed", error);
    return redirectTo("/manage/groups?error=1");
  }
}
