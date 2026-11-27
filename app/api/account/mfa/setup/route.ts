import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { sendMfaSetupEmail } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export async function GET() {
  return redirectTo("/security");
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const ip = getIp(request);
    const limit = await rateLimit(`mfa:setup:${ip}:${session.userId}`, 5, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many MFA setup requests" }, { status: 429 });

    await sendMfaSetupEmail(session.userId);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: session.userId,
      targetEmail: session.email,
      action: "account.mfa.setup",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });
    return redirectTo("/security?ok=mfa");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("MFA setup email failed", error);
    return redirectTo("/security?error=1");
  }
}
