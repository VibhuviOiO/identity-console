import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { createReview, processReviewSnapshot } from "@/lib/reviews";
import { getUser, listUsers } from "@/lib/keycloak-admin";
import { workspaceAdmins } from "@/lib/workspace";
import { after } from "next/server";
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
    const limit = await rateLimit(`admin:review:${ip}:${session.userId}`, 5, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many review campaigns" }, { status: 429 });

    const name = stringField(form, "name", 120);
    const due = stringField(form, "dueAt", 20);
    if (!name) throw new HttpError(400, "Campaign name is required");
    const dueAt = due ? new Date(`${due}T23:59:59Z`).getTime() : null;
    if (due && !Number.isFinite(dueAt)) throw new HttpError(400, "Invalid due date");
    const requestedReviewer = stringField(form, "reviewerId", 80) || session.userId;
    const admins = await workspaceAdmins();
    if (!admins.some((admin) => admin.user_id === requestedReviewer)) {
      throw new HttpError(400, "Reviewer must be a workspace admin");
    }
    const reviewer = await getUser(requestedReviewer);

    const review = await createReview({
      name,
      dueAt,
      actor: session.userId,
      reviewerId: requestedReviewer,
      reviewerEmail: reviewer.email || reviewer.username || null,
    });
    after(() => processReviewSnapshot(review.id));
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: String(review.id),
      action: "admin.review.create",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { name, dueAt },
    });
    return redirectTo(`/manage/reviews/${review.id}`);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Review create failed", error);
    return redirectTo("/manage/reviews?error=1");
  }
}
