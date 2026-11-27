import { NextResponse } from "next/server";
import { endSessionUrl } from "@/lib/oidc";
import { appUrl } from "@/lib/env";
import { deleteSession, clearSessionCookie, getSession } from "@/lib/session";
import { assertCsrf, errorResponse, formDataOrThrow, getIp } from "@/lib/http";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.redirect(new URL("/signed-out", appUrl()), 303);
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);

    await deleteSession(session.id);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "auth.logout",
      result: "ok",
      ip: getIp(request),
      userAgent: request.headers.get("user-agent") || undefined,
    });

    const target = session.idToken ? endSessionUrl(session.idToken) : new URL("/signed-out", appUrl()).toString();
    const response = NextResponse.redirect(target, 303);
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
