import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { sendResetEmail } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const ip = getIp(request);
    const byUser = await rateLimit(`reset:user:${session.userId}`, 5, 60_000);
    const byIp = await rateLimit(`reset:ip:${ip}`, 10, 60_000);
    if (!byUser.ok || !byIp.ok) return Response.json({ error: "Too many reset requests" }, { status: 429 });

    await sendResetEmail(session.userId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: session.userId,
      targetEmail: session.email,
      action: "account.password.reset",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });
    return redirectTo("/security?ok=reset");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Password reset failed", error);
    return redirectTo("/security?error=1");
  }
}
