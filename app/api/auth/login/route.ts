import { NextResponse } from "next/server";
import { getIp, safeReturnTo } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { authorizationUrl, newPending } from "@/lib/oidc";
import { appUrl } from "@/lib/env";
import { setPendingCookie } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getIp(request);
  const limit = await rateLimit(`login:${ip}`, 20, 60_000);
  if (!limit.ok) {
    return NextResponse.redirect(new URL("/auth/error?error=rate_limited", appUrl()), 303);
  }
  const returnTo = safeReturnTo(new URL(request.url).searchParams.get("returnTo"), appUrl());
  const requestedAction = new URL(request.url).searchParams.get("action");
  const kcAction = requestedAction === "CONFIGURE_TOTP" ? requestedAction : undefined;
  const pending = newPending(returnTo, kcAction);
  const response = NextResponse.redirect(authorizationUrl(pending), 303);
  setPendingCookie(response, pending);
  return response;
}
