import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { appDefinitions } from "@/lib/apps";
import { isWorkspaceAdmin, isWorkspaceMember } from "@/lib/workspace";
import { decideAccessRequest, getAccessRequest } from "@/lib/access-requests";
import { setAppAccess } from "@/lib/keycloak-admin";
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
    const id = Number(stringField(form, "id", 20));
    const decision = stringField(form, "decision", 10);
    if (!Number.isInteger(id) || !["approve", "deny"].includes(decision)) throw new HttpError(400, "Invalid decision");
    const ip = getIp(request);
    const limit = await rateLimit(`admin:request:${ip}:${session.userId}`, 30, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many decisions" }, { status: 429 });

    const pending = await getAccessRequest(id);
    if (!pending || !(await isWorkspaceMember(pending.user_id))) throw new HttpError(404, "Request not found");
    if (decision === "approve") {
      const app = (await appDefinitions()).find((item) => item.clientId === pending.client_id);
      if (!app) throw new HttpError(404, "Application not found");
      await setAppAccess(pending.user_id, app, true);
    }
    const requestRow = await decideAccessRequest(id, session.userId, decision === "approve");
    if (!requestRow) throw new HttpError(404, "Request not found");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: requestRow.user_id,
      targetEmail: requestRow.user_email,
      action: "admin.access.request",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { clientId: requestRow.client_id, decision },
    });
    return redirectTo("/manage/requests?ok=decided");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Access request decision failed", error);
    return redirectTo("/manage/requests?error=1");
  }
}
