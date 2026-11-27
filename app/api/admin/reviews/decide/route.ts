import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { decideReviewItem } from "@/lib/reviews";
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
    const reviewId = stringField(form, "reviewId", 40);
    const itemId = stringField(form, "itemId", 40);
    const decision = stringField(form, "decision", 10);
    if (!reviewId || !itemId || !["keep", "revoke"].includes(decision)) throw new HttpError(400, "Invalid review decision");
    const ip = getIp(request);
    const limit = await rateLimit(`admin:review-decide:${ip}:${session.userId}`, 60, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many review decisions" }, { status: 429 });

    const item = await decideReviewItem({
      reviewId,
      itemId,
      decision: decision as "keep" | "revoke",
      actor: session.userId,
    });
    if (!item) throw new HttpError(404, "Review item not found or already decided");
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: item.user_id,
      targetEmail: item.user_email,
      action: "admin.review.decision",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { reviewId, itemId, decision, clientId: item.client_id },
    });
    return redirectTo(`/manage/reviews/${reviewId}`);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Review decision failed", error);
    return redirectTo("/manage/reviews?error=1");
  }
}
