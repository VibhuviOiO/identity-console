import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { updateUser } from "@/lib/keycloak-admin";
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
    const limit = await rateLimit(`profile:${ip}:${session.userId}`, 20, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many profile updates" }, { status: 429 });

    const firstName = stringField(form, "firstName", 80);
    const lastName = stringField(form, "lastName", 80);
    const email = stringField(form, "email", 254);
    if (!firstName || !lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, "Invalid profile fields");
    }

    await updateUser(session.userId, { firstName, lastName, email });
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: session.userId,
      targetEmail: email,
      action: "account.profile.update",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { fields: ["firstName", "lastName", "email"] },
    });
    return redirectTo("/profile?ok=1");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Profile update failed", error);
    return redirectTo("/profile?error=1");
  }
}
