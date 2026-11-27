import { safeEqual } from "@/lib/crypto";
import { findUserByEmail, createUser, listUsers, type KeycloakUser } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
const LIST_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
const ERROR_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:Error";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/scim+json", "cache-control": "no-store" },
  });
}

function error(status: number, detail: string) {
  return json({ schemas: [ERROR_SCHEMA], status, detail }, status);
}

function authorized(request: Request): boolean {
  const expected = process.env.SCIM_TOKEN;
  if (!expected) return false;
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return Boolean(token) && safeEqual(token, expected);
}

export function mapScimUser(user: KeycloakUser) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return {
    schemas: [USER_SCHEMA],
    id: user.id,
    userName: user.username || user.email,
    name: { givenName: user.firstName, familyName: user.lastName, formatted: name || undefined },
    emails: user.email ? [{ value: user.email, primary: true, type: "work" }] : [],
    active: user.enabled !== false,
    meta: {
      resourceType: "User",
      created: user.createdTimestamp ? new Date(user.createdTimestamp).toISOString() : undefined,
    },
  };
}

export async function GET(request: Request) {
  if (!process.env.SCIM_TOKEN) return error(503, "SCIM provisioning is not enabled");
  if (!authorized(request)) return error(401, "Invalid SCIM bearer token");

  const url = new URL(request.url);
  const startIndex = Math.max(1, Number(url.searchParams.get("startIndex") || 1));
  const count = Math.min(100, Math.max(1, Number(url.searchParams.get("count") || 100)));
  const filter = url.searchParams.get("filter") || "";
  const match = filter.match(/(?:userName|emails\.value)\s+eq\s+"([^"]+)"/i);

  let users: KeycloakUser[];
  if (match) {
    const found = await findUserByEmail(match[1]);
    users = found ? [found] : [];
  } else {
    users = await listUsers();
  }
  const totalResults = users.length;
  const page = users.slice(startIndex - 1, startIndex - 1 + count);
  return json({
    schemas: [LIST_SCHEMA],
    totalResults,
    startIndex,
    itemsPerPage: page.length,
    Resources: page.map(mapScimUser),
  });
}

export async function POST(request: Request) {
  if (!process.env.SCIM_TOKEN) return error(503, "SCIM provisioning is not enabled");
  if (!authorized(request)) return error(401, "Invalid SCIM bearer token");

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return error(400, "Invalid JSON body");
  }

  const userName = typeof body.userName === "string" ? body.userName.trim() : "";
  const emails = Array.isArray(body.emails) ? body.emails : [];
  const email = typeof (emails[0] as { value?: unknown })?.value === "string"
    ? String((emails[0] as { value: string }).value).trim().toLowerCase()
    : "";
  const name = (body.name || {}) as { givenName?: string; familyName?: string };
  const firstName = String(name.givenName || "").trim();
  const lastName = String(name.familyName || "").trim();
  if (!userName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return error(400, "userName and a work e-mail are required");
  }
  if (await findUserByEmail(email)) return error(409, "A user with this e-mail already exists");

  const user = await createUser({
    email,
    firstName: firstName || userName,
    lastName: lastName || "User",
    username: userName,
  });
  await recordAudit({
    actorId: "scim",
    actorEmail: "scim",
    targetId: user.id,
    targetEmail: email,
    action: "scim.user.create",
    result: "ok",
  });
  return json(mapScimUser(user), 201);
}
