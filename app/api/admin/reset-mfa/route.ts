import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin, isWorkspaceMember } from "@/lib/workspace";
import { getMfaPolicy } from "@/lib/policy";
import { getUser, resetMfa, setRequiredAction, userHasClientRole } from "@/lib/keycloak-admin";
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
    const target = await getUser(userId);
    if (!(await isWorkspaceMember(target.id))) throw new HttpError(403, "Target is outside this workspace");

    const ip = getIp(request);
    const limit = await rateLimit(`admin:mfa-reset:${ip}:${session.userId}`, 10, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many MFA resets" }, { status: 429 });

    const removed = await resetMfa(userId);
    const policy = await getMfaPolicy();
    const targetIsAdmin = await userHasClientRole(userId, "regulsoft-account", "admin");
    if (policy.scope === "all" || (policy.scope === "admins" && targetIsAdmin)) {
      await setRequiredAction(userId, "CONFIGURE_TOTP", true);
    }
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: userId,
      targetEmail: target.email,
      action: "admin.user.mfa.reset",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { removed, requiredAgain: policy.scope === "all" || (policy.scope === "admins" && targetIsAdmin) },
    });
    return redirectTo("/manage?ok=mfa-reset");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("MFA reset failed", error);
    return redirectTo("/manage?error=1");
  }
}
