import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { listConsents, revokeConsent } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const clientId = stringField(form, "clientId", 200);
    if (!clientId) throw new HttpError(400, "Missing client");
    const limit = await rateLimit(`consent:${getIp(request)}:${session.userId}`, 20, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many revocations" }, { status: 429 });

    const consents = await listConsents(session.userId);
    if (!consents.some((item) => item.clientId === clientId)) throw new HttpError(404, "Consent not found");
    await revokeConsent(session.userId, clientId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: session.userId,
      targetEmail: session.email,
      action: "account.consent.revoke",
      result: "ok",
      ip: getIp(request),
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { clientId },
    });
    return redirectTo("/apps?ok=1");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Consent revoke failed", error);
    return redirectTo("/apps?error=1");
  }
}
