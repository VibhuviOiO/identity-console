import { NextResponse } from "next/server";
import { HttpError, errorResponse, getIp } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { exchangeCode } from "@/lib/oidc";
import { clearPendingCookie, readPending, setSessionCookie } from "@/lib/session";
import { verifyAccessToken, verifyIdToken } from "@/lib/oidc";
import { createSession } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { appUrl } from "@/lib/env";
import { promoteFirstOwner } from "@/lib/first-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failure(request: Request, reason: string) {
  const response = NextResponse.redirect(new URL(`/auth/error?error=${encodeURIComponent(reason)}`, appUrl()), 303);
  clearPendingCookie(response);
  return response;
}

export async function GET(request: Request) {
  try {
    const ip = getIp(request);
    const limit = await rateLimit(`callback:${ip}`, 30, 60_000);
    if (!limit.ok) return failure(request, "rate_limited");

    const url = new URL(request.url);
    const error = url.searchParams.get("error");
    if (error) return failure(request, "provider_error");
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) return failure(request, "missing_code");

    const pending = await readPending();
    if (!pending) return failure(request, "expired_state");
    if (pending.state !== state) throw new HttpError(400, "OIDC state mismatch");

    const tokens = await exchangeCode(code, pending.verifier);
    if (!tokens.id_token) return failure(request, "missing_id_token");
    const idClaims = await verifyIdToken(tokens.id_token, pending.nonce);
    const accessClaims = await verifyAccessToken(tokens.access_token);
    const claims = { ...idClaims, ...accessClaims };
    const sid = typeof accessClaims.sid === "string" ? accessClaims.sid : undefined;
    const sessionId = await createSession({
      idToken: tokens.id_token,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      claims,
      sid,
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    try {
      await promoteFirstOwner(claims);
    } catch (bootstrapError) {
      console.error("First-owner bootstrap failed", bootstrapError);
    }

    await recordAudit({
      actorId: String(claims.sub),
      actorEmail: typeof claims.email === "string" ? claims.email : null,
      action: "auth.login",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    const response = NextResponse.redirect(new URL(pending.returnTo, appUrl()), 303);
    clearPendingCookie(response);
    setSessionCookie(response, sessionId);
    return response;
  } catch (error) {
    console.error("OIDC callback failed", error);
    return errorResponse(error);
  }
}
