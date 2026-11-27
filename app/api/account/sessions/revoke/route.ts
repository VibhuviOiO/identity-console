import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { listSessions, revokeSession } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const sessionId = stringField(form, "sessionId", 200);
    if (!sessionId) throw new HttpError(400, "Missing session");
    if (sessionId === session.sid) throw new HttpError(400, "Use sign out for the current session");
    const limit = await rateLimit(`revoke:${getIp(request)}:${session.userId}`, 20, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many revocations" }, { status: 429 });

    const ownSessions = await listSessions(session.userId);
    if (!ownSessions.some((item) => item.id === sessionId)) throw new HttpError(404, "Session not found");
    await revokeSession(session.userId, sessionId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: session.userId,
      targetEmail: session.email,
      action: "account.session.revoke",
      result: "ok",
      ip: getIp(request),
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { sessionId },
    });
    return redirectTo("/security?ok=session");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Session revoke failed", error);
    return redirectTo("/security?error=1");
  }
}
