import { safeEqual } from "@/lib/crypto";
import { getUser, updateUser } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";
import { mapScimUser } from "../route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!process.env.SCIM_TOKEN) return error(503, "SCIM provisioning is not enabled");
  if (!authorized(request)) return error(401, "Invalid SCIM bearer token");
  const { id } = await params;
  try {
    return json(mapScimUser(await getUser(id)));
  } catch {
    return error(404, "User not found");
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!process.env.SCIM_TOKEN) return error(503, "SCIM provisioning is not enabled");
  if (!authorized(request)) return error(401, "Invalid SCIM bearer token");
  const { id } = await params;
  let body: { Operations?: Array<{ op?: string; path?: string; value?: unknown }> };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return error(400, "Invalid JSON body");
  }
  const fields: Record<string, unknown> = {};
  for (const op of body.Operations || []) {
    if (op.op?.toLowerCase() !== "replace") continue;
    if (op.path === "active") fields.enabled = Boolean(op.value);
    if (op.path === "name.givenName") fields.firstName = String(op.value || "").slice(0, 80);
    if (op.path === "name.familyName") fields.lastName = String(op.value || "").slice(0, 80);
    if (op.path === "emails[type eq \"work\"].value" || op.path === "emails") {
      const value = Array.isArray(op.value) ? (op.value[0] as { value?: string })?.value : op.value;
      if (typeof value === "string") fields.email = value.slice(0, 254);
    }
  }
  if (Object.keys(fields).length === 0) return error(400, "No supported replace operations");
  try {
    await updateUser(id, fields);
    await recordAudit({ actorId: "scim", actorEmail: "scim", targetId: id, action: "scim.user.update", result: "ok" });
    return json(mapScimUser(await getUser(id)));
  } catch {
    return error(404, "User not found");
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!process.env.SCIM_TOKEN) return error(503, "SCIM provisioning is not enabled");
  if (!authorized(request)) return error(401, "Invalid SCIM bearer token");
  const { id } = await params;
  try {
    await updateUser(id, { enabled: false });
    await recordAudit({ actorId: "scim", actorEmail: "scim", targetId: id, action: "scim.user.disable", result: "ok" });
    return new Response(null, { status: 204 });
  } catch {
    return error(404, "User not found");
  }
}
