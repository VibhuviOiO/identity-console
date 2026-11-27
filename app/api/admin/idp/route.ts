import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { upsertIdentityProvider } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const providers: Record<string, string> = {
  google: "google",
  github: "github",
  microsoft: "microsoft",
};

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    if (!(await isWorkspaceAdmin(session))) throw new HttpError(403, "Admin access required");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const alias = stringField(form, "alias", 40);
    if (!providers[alias]) throw new HttpError(400, "Unsupported identity provider");
    const clientId = stringField(form, "clientId", 300);
    const clientSecret = stringField(form, "clientSecret", 500);
    const enabled = form.get("enabled") === "on";
    if (!clientId) throw new HttpError(400, "Client ID is required");
    const ip = getIp(request);
    const limit = await rateLimit(`admin:idp:${ip}:${session.userId}`, 10, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many identity provider changes" }, { status: 429 });

    await upsertIdentityProvider({
      alias,
      providerId: providers[alias],
      clientId,
      clientSecret: clientSecret || undefined,
      enabled,
    });
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: alias,
      action: "admin.identity-provider.update",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { alias, providerId: providers[alias], enabled },
    });
    return redirectTo("/manage/settings/social?ok=saved");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Identity provider update failed", error);
    return redirectTo("/manage/settings/social?error=1");
  }
}
