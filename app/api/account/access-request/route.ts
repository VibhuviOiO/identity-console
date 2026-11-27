import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { appDefinitions, canAccess } from "@/lib/apps";
import { createAccessRequest } from "@/lib/access-requests";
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
    const app = (await appDefinitions()).find((item) => item.clientId === clientId);
    if (!app) throw new HttpError(404, "Application not found");
    if (canAccess(session.claims, app.clientId)) return redirectTo("/apps?ok=already");
    const ip = getIp(request);
    const limit = await rateLimit(`access-request:${ip}:${session.userId}`, 10, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many access requests" }, { status: 429 });

    await createAccessRequest({ userId: session.userId, email: session.email, clientId: app.clientId });
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: app.clientId,
      action: "account.access.request",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { clientId: app.clientId },
    });
    return redirectTo("/apps?ok=requested");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Access request failed", error);
    return redirectTo("/apps?error=1");
  }
}
