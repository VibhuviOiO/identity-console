import "server-only";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { JWTPayload } from "jose";
import { execute, query } from "./db";
import { randomToken, seal, unseal } from "./crypto";
import { appUrl } from "./env";
import { refreshTokens, verifyAccessToken, verifyIdToken, type PendingAuth } from "./oidc";

export const SESSION_COOKIE = "kcaccount_session";
export const PENDING_COOKIE = "kcaccount_pending";

export type Session = {
  id: string;
  userId: string;
  username: string | null;
  email: string | null;
  name: string | null;
  claims: JWTPayload;
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  csrfToken: string;
  sid: string | null;
  expiresAt: number;
};

type SessionRow = {
  id: string;
  user_id: string;
  username: string | null;
  email: string | null;
  name: string | null;
  access_token_enc: string;
  refresh_token_enc: string | null;
  id_token_enc: string | null;
  claims_json: string;
  expires_at: number;
  csrf_token: string;
  sid: string | null;
};

function secureCookie(): boolean {
  // Secure only when the public origin is HTTPS. `next start` on http://localhost
  // is a production build but not a secure origin; marking the cookie Secure there
  // breaks sign-in in browsers that do not grant localhost the secure-cookie exception.
  return appUrl().startsWith("https://");
}

function rowToSession(row: SessionRow): Session | null {
  try {
    const accessToken = unseal(row.access_token_enc);
    const refreshToken = row.refresh_token_enc ? unseal(row.refresh_token_enc) : null;
    const idToken = row.id_token_enc ? unseal(row.id_token_enc) : null;
    if (!accessToken) return null;
    return {
      id: row.id,
      userId: row.user_id,
      username: row.username,
      email: row.email,
      name: row.name,
      claims: JSON.parse(row.claims_json) as JWTPayload,
      accessToken,
      refreshToken,
      idToken,
      csrfToken: row.csrf_token,
      sid: row.sid,
      expiresAt: row.expires_at,
    };
  } catch {
    return null;
  }
}

async function refreshRow(row: SessionRow): Promise<Session | null> {
  const refreshToken = row.refresh_token_enc ? unseal(row.refresh_token_enc) : null;
  if (!refreshToken) {
    await execute("DELETE FROM sessions WHERE id = ?", [row.id]);
    return null;
  }
  try {
    const tokens = await refreshTokens(refreshToken);
    const claims = await verifyAccessToken(tokens.access_token);
    const newRefresh = tokens.refresh_token || refreshToken;
    const expiresAt = Date.now() + (tokens.expires_in ?? 300) * 1000;
    await execute(
      `UPDATE sessions SET access_token_enc = ?, refresh_token_enc = ?, expires_at = ?, claims_json = ? WHERE id = ?`,
      [seal(tokens.access_token), seal(newRefresh), expiresAt, JSON.stringify(claims), row.id],
    );
    return rowToSession({
      ...row,
      access_token_enc: seal(tokens.access_token),
      refresh_token_enc: seal(newRefresh),
      expires_at: expiresAt,
      claims_json: JSON.stringify(claims),
    });
  } catch {
    await execute("DELETE FROM sessions WHERE id = ?", [row.id]);
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const id = store.get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const rows = await query<SessionRow>("SELECT * FROM sessions WHERE id = ?", [id]);
  const row = rows[0];
  if (!row) return null;
  if (row.expires_at <= Date.now() + 30_000) return refreshRow(row);
  return rowToSession(row);
}

export async function createSession(input: {
  idToken: string;
  accessToken: string;
  refreshToken?: string;
  claims: JWTPayload;
  sid?: string;
  ip?: string;
  userAgent?: string;
}): Promise<string> {
  const id = randomToken(32);
  const csrfToken = randomToken(24);
  const expiresAt = Date.now() + 5 * 60 * 1000;
  const userId = String(input.claims.sub);
  const username = typeof input.claims.preferred_username === "string" ? input.claims.preferred_username : null;
  const email = typeof input.claims.email === "string" ? input.claims.email : null;
  const name = typeof input.claims.name === "string" ? input.claims.name : null;
  await execute(
    `INSERT INTO sessions
      (id, user_id, username, email, name, access_token_enc, refresh_token_enc, id_token_enc, claims_json,
       expires_at, csrf_token, sid, created_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      username,
      email,
      name,
      seal(input.accessToken),
      input.refreshToken ? seal(input.refreshToken) : null,
      seal(input.idToken),
      JSON.stringify(input.claims),
      expiresAt,
      csrfToken,
      input.sid ?? null,
      Date.now(),
      input.ip ?? null,
      input.userAgent ?? null,
    ],
  );
  return id;
}

export async function deleteSession(id: string): Promise<void> {
  await execute("DELETE FROM sessions WHERE id = ?", [id]);
}

export function setSessionCookie(response: NextResponse, id: string): void {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: id,
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookie(),
    path: "/",
    maxAge: 8 * 60 * 60,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookie(),
    path: "/",
    maxAge: 0,
  });
}

export async function readPending(): Promise<PendingAuth | null> {
  const store = await cookies();
  const raw = store.get(PENDING_COOKIE)?.value;
  if (!raw) return null;
  const json = unseal(raw);
  if (!json) return null;
  try {
    const pending = JSON.parse(json) as PendingAuth;
    if (Date.now() - pending.createdAt > 10 * 60 * 1000) return null;
    return pending;
  } catch {
    return null;
  }
}

export function setPendingCookie(response: NextResponse, pending: PendingAuth): void {
  response.cookies.set({
    name: PENDING_COOKIE,
    value: seal(JSON.stringify(pending)),
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookie(),
    path: "/",
    maxAge: 10 * 60,
  });
}

export function clearPendingCookie(response: NextResponse): void {
  response.cookies.set({
    name: PENDING_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookie(),
    path: "/",
    maxAge: 0,
  });
}

export async function exchangeSession(input: {
  idToken: string;
  accessToken: string;
  refreshToken?: string;
  nonce: string;
  sid?: string;
  ip?: string;
  userAgent?: string;
}): Promise<string> {
  const idClaims = await verifyIdToken(input.idToken, input.nonce);
  const accessClaims = await verifyAccessToken(input.accessToken);
  const claims = { ...idClaims, ...accessClaims };
  return createSession({
    idToken: input.idToken,
    accessToken: input.accessToken,
    refreshToken: input.refreshToken,
    claims,
    sid: input.sid,
    ip: input.ip,
    userAgent: input.userAgent,
  });
}
