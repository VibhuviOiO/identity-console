import "server-only";
import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { appUrl, clientId, clientSecret, issuer } from "./env";
import { randomToken } from "./crypto";

export type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
};

export type PendingAuth = {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  kcAction?: string;
  createdAt: number;
};

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function jwksUrl(): string {
  return `${issuer()}/protocol/openid-connect/certs`;
}

function getJwks() {
  if (!jwks) jwks = createRemoteJWKSet(new URL(jwksUrl()));
  return jwks;
}

export function redirectUri(): string {
  return `${appUrl()}/api/auth/callback`;
}

export function authorizationUrl(pending: PendingAuth): string {
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid profile email",
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: createHash("sha256").update(pending.verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  if (pending.kcAction) params.set("kc_action", pending.kcAction);
  return `${issuer()}/protocol/openid-connect/auth?${params.toString()}`;
}

export function newPending(returnTo = "/overview", kcAction?: string): PendingAuth {
  return {
    state: randomToken(24),
    nonce: randomToken(24),
    verifier: randomToken(48),
    returnTo,
    kcAction,
    createdAt: Date.now(),
  };
}

export async function exchangeCode(code: string, verifier: string): Promise<TokenResponse> {
  const response = await fetch(`${issuer()}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId(),
      client_secret: clientSecret(),
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    }),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error_description || data.error || "Token exchange failed");
  }
  return data as TokenResponse;
}

export async function refreshTokens(refreshToken: string): Promise<TokenResponse> {
  const response = await fetch(`${issuer()}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId(),
      client_secret: clientSecret(),
      refresh_token: refreshToken,
    }),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description || data.error || "Token refresh failed");
  return data as TokenResponse;
}

export async function verifyIdToken(idToken: string, nonce: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(idToken, getJwks(), {
    issuer: issuer(),
    audience: clientId(),
  });
  if (payload.nonce !== nonce) throw new Error("ID token nonce mismatch");
  if (!payload.sub) throw new Error("ID token has no subject");
  return payload;
}

export async function verifyAccessToken(accessToken: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(accessToken, getJwks(), {
    issuer: issuer(),
  });
  if (!payload.sub) throw new Error("Access token has no subject");
  return payload;
}

export function endSessionUrl(idToken: string): string {
  const params = new URLSearchParams({
    client_id: clientId(),
    post_logout_redirect_uri: `${appUrl()}/signed-out`,
    id_token_hint: idToken,
  });
  return `${issuer()}/protocol/openid-connect/logout?${params.toString()}`;
}
