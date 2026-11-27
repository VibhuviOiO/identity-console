import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { remindReview } from "@/lib/reviews";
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
    if (!reviewId) throw new HttpError(400, "Missing review");
    const ip = getIp(request);
    const limit = await rateLimit(`admin:review-remind:${ip}:${session.userId}`, 5, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many reminders" }, { status: 429 });

    const result = await remindReview(reviewId);
    if (!result.ok) return redirectTo(`/manage/reviews/${reviewId}?error=mail`);
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: reviewId,
      action: "admin.review.reminder",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });
    return redirectTo(`/manage/reviews/${reviewId}?ok=reminder`);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Review reminder failed", error);
    return redirectTo("/manage/reviews?error=1");
  }
}
