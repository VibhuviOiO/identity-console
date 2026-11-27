import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin, isWorkspaceMember } from "@/lib/workspace";
import { addGroupMember, removeGroupMember } from "@/lib/keycloak-admin";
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
    const limit = await rateLimit(`admin:group-member:${ip}:${session.userId}`, 40, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many group changes" }, { status: 429 });

    const groupId = stringField(form, "groupId", 200);
    const userId = stringField(form, "userId", 200);
    const action = stringField(form, "action", 20);
    if (!groupId || !userId || !["add", "remove"].includes(action)) throw new HttpError(400, "Invalid group change");
    if (!(await isWorkspaceMember(userId))) throw new HttpError(403, "Target is outside this workspace");

    if (action === "add") await addGroupMember(groupId, userId);
    else await removeGroupMember(groupId, userId);

    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: userId,
      action: action === "add" ? "admin.group.member.add" : "admin.group.member.remove",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { groupId },
    });
    return redirectTo("/manage/groups?ok=member");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Group membership change failed", error);
    return redirectTo("/manage/groups?error=1");
  }
}
