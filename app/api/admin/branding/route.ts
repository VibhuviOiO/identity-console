import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { clearBranding, setBranding } from "@/lib/branding";
import { clearRealmBranding, updateRealmBranding } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeAsset(value: string): string {
  if (!value) return "";
  return value.startsWith("https://") || value.startsWith("http://") || value.startsWith("/") ? value : "";
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    if (!(await isWorkspaceAdmin(session))) throw new HttpError(403, "Admin access required");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const ip = getIp(request);
    const limit = await rateLimit(`admin:branding:${ip}:${session.userId}`, 10, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many branding changes" }, { status: 429 });

    if (form.get("action") === "reset") {
      await clearBranding();
      await clearRealmBranding();
      await recordAudit({
        actorId: session.userId, actorEmail: session.email, action: "admin.branding.reset", result: "ok", ip,
        userAgent: request.headers.get("user-agent") || undefined,
      });
      return redirectTo("/manage/settings/branding?ok=reset");
    }

    const name = stringField(form, "name", 80);
    const primaryColor = stringField(form, "primaryColor", 7);
    if (!name) throw new HttpError(400, "Brand name is required");
    if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor)) throw new HttpError(400, "Primary colour must be a 6-digit hex value");
    const logoUrl = safeAsset(stringField(form, "logoUrl", 500));
    const supportUrl = safeAsset(stringField(form, "supportUrl", 500));
    if (stringField(form, "logoUrl", 500) && !logoUrl) throw new HttpError(400, "Logo URL must be http(s) or a local path");
    if (stringField(form, "supportUrl", 500) && !supportUrl) throw new HttpError(400, "Support URL must be http(s) or a local path");

    await setBranding({
      name,
      tagline: stringField(form, "tagline", 160),
      logoUrl,
      primaryColor,
      supportUrl,
    }, session.userId);
    await updateRealmBranding({ name, color: primaryColor, tagline: stringField(form, "tagline", 160), logoUrl });
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "admin.branding.update",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { name, primaryColor },
    });
    return redirectTo("/manage/settings/branding?ok=1");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Branding update failed", error);
    return redirectTo("/manage/settings/branding?error=1");
  }
}
