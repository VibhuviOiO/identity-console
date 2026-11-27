import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { auditRetentionDays, purgeAuditOlderThan, recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    if (!(await isWorkspaceAdmin(session))) throw new HttpError(403, "Admin access required");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const requested = Number(stringField(form, "days", 5) || auditRetentionDays());
    const days = Number.isFinite(requested) ? Math.min(3650, Math.max(30, Math.floor(requested))) : auditRetentionDays();
    const ip = getIp(request);
    const limit = await rateLimit(`admin:audit-purge:${ip}:${session.userId}`, 2, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many purge attempts" }, { status: 429 });

    const result = await purgeAuditOlderThan(days);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "admin.audit.purge",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { days, removed: result.removed, cutoff: result.cutoff },
    });
    return redirectTo(`/manage/audit?ok=purged&removed=${result.removed}`);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Audit purge failed", error);
    return redirectTo("/manage/audit?error=1");
  }
}
