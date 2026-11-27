import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { setMfaRequiredForUsers } from "@/lib/keycloak-admin";
import { setMfaPolicy } from "@/lib/policy";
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
    const requested = form.get("scope");
    const scope = requested === "all" || requested === "admins" ? requested : "off";
    const required = scope !== "off";
    const ip = getIp(request);
    const limit = await rateLimit(`admin:mfa-policy:${ip}:${session.userId}`, 5, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many policy changes" }, { status: 429 });

    const result = await setMfaRequiredForUsers(required, scope);
    await setMfaPolicy(scope, session.userId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: "mfa-policy",
      action: "admin.mfa.policy.update",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { scope, required, ...result },
    });
    return redirectTo("/manage/settings/security?ok=policy");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("MFA policy update failed", error);
    return redirectTo("/manage/settings/security?error=1");
  }
}
