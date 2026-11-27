import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { appDefinitions, createApplicationRecord } from "@/lib/apps";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { createOidcApplication, createSamlApplication } from "@/lib/keycloak-admin";
import { createSecretReveal } from "@/lib/app-secret";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    if (!(await isWorkspaceAdmin(session))) throw new HttpError(403, "Admin access required");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const ip = getIp(request);
    const limit = await rateLimit(`admin:app:${ip}:${session.userId}`, 10, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many application changes" }, { status: 429 });

    const name = stringField(form, "name", 80);
    const clientId = stringField(form, "clientId", 64).toLowerCase();
    const baseUrl = stringField(form, "baseUrl", 500).replace(/\/+$/, "");
    const description = stringField(form, "description", 200);
    const type = stringField(form, "type", 20) || "public";
    if (!["public", "confidential", "saml"].includes(type)) throw new HttpError(400, "Invalid application type");
    if (!name) throw new HttpError(400, "Application name is required");
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(clientId)) throw new HttpError(400, "Use 2-63 lower-case letters, digits or dashes");
    let parsed: URL;
    try { parsed = new URL(baseUrl); } catch { throw new HttpError(400, "Base URL is invalid"); }
    if (!["http:", "https:"].includes(parsed.protocol)) throw new HttpError(400, "Base URL must be http(s)");
    if ((await appDefinitions()).some((app) => app.clientId === clientId)) throw new HttpError(409, "Client ID already exists");

    if (type === "saml") {
      const created = await createSamlApplication({ clientId, name, baseUrl, description });
      await createApplicationRecord({ clientId, name, description, href: baseUrl, protocol: "saml" });
      await recordAudit({
        actorId: session.userId,
        actorEmail: session.email,
        targetId: created.id,
        action: "admin.application.create",
        result: "ok",
        ip,
        userAgent: request.headers.get("user-agent") || undefined,
        metadata: { clientId, name, baseUrl, protocol: "saml" },
      });
      return redirectTo("/manage/apps?ok=saml");
    }

    const confidential = type === "confidential";
    const created = await createOidcApplication({
      clientId,
      name,
      baseUrl,
      description,
      publicClient: !confidential,
    });
    await createApplicationRecord({
      clientId,
      name,
      description,
      href: baseUrl,
      confidential,
      secret: created.secret,
    });
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: created.id,
      action: "admin.application.create",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { clientId, name, baseUrl, protocol: "oidc", confidential },
    });
    if (confidential) {
      const token = createSecretReveal(clientId);
      return redirectTo(`/manage/apps/secret/${token}`);
    }
    return redirectTo("/manage/apps?ok=created");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Application create failed", error);
    return redirectTo("/manage/apps?error=1");
  }
}
