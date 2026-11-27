import "server-only";
import { execute, query } from "./db";
import { appDefinitions } from "./apps";
import { listUsersPage, revokeAppAccess, userAppAccess } from "./keycloak-admin";
import { currentWorkspaceId, workspaceUserIds } from "./workspace";
import { sendMail } from "./mailer";

export type ReviewStatus = "snapshotting" | "open" | "closed";
export type ReviewDecision = "pending" | "keep" | "revoke";

export type AccessReview = {
  id: number | string;
  name: string;
  status: ReviewStatus;
  created_by: string | null;
  created_at: number;
  due_at: number | null;
  closed_at: number | null;
  reviewer_id: string | null;
  reviewer_email: string | null;
  last_reminder_at: number | null;
};

export type ReviewItem = {
  id: number | string;
  review_id: number | string;
  user_id: string;
  user_email: string | null;
  client_id: string;
  app_name: string | null;
  decision: ReviewDecision;
  decided_by: string | null;
  decided_at: number | null;
};

export type ReviewSummary = AccessReview & {
  total: number;
  pending: number;
  revoked: number;
};

export type SnapshotJob = {
  review_id: number | string;
  cursor_user_id: string | null;
  users_done: number;
  total_users: number;
  state: string;
  error: string | null;
  updated_at: number;
};

export async function createReview(input: {
  name: string;
  dueAt?: number | null;
  actor: string;
  reviewerId?: string;
  reviewerEmail?: string | null;
}): Promise<AccessReview> {
  const inserted = await query<{ id: number | string }>(
    `INSERT INTO access_reviews
      (name, status, created_by, created_at, due_at, reviewer_id, reviewer_email, workspace_id)
     VALUES (?, 'snapshotting', ?, ?, ?, ?, ?, ?) RETURNING id`,
    [
      input.name,
      input.actor,
      Date.now(),
      input.dueAt ?? null,
      input.reviewerId || input.actor,
      input.reviewerEmail || null,
      currentWorkspaceId(),
    ],
  );
  const id = inserted[0]?.id;
  if (!id) throw new Error("Review was not created");
  await execute(
    `INSERT INTO review_snapshot_jobs (review_id, users_done, total_users, state, updated_at)
     VALUES (?, 0, 0, 'pending', ?)`,
    [id, Date.now()],
  );
  const review = await getReview(id);
  if (!review) throw new Error("Review was not readable after creation");
  return review;
}

export async function processReviewSnapshot(reviewId: number | string): Promise<void> {
  const jobs = await query<SnapshotJob>("SELECT * FROM review_snapshot_jobs WHERE review_id = ?", [reviewId]);
  const job = jobs[0];
  if (!job || job.state === "done") return;
  await execute("UPDATE review_snapshot_jobs SET state = 'running', updated_at = ? WHERE review_id = ?", [
    Date.now(),
    reviewId,
  ]);

  try {
    const apps = await appDefinitions();
    const memberIds = await workspaceUserIds();
    let done = Number(job.users_done || 0);
    const batchSize = 20;

    for (;;) {
      const page = await listUsersPage(done, batchSize);
      if (page.length === 0) break;
      for (const user of page) {
        if (!memberIds.has(user.id)) continue;
        for (const app of apps) {
          if (!(await userAppAccess(user.id, app))) continue;
          await execute(
            `INSERT INTO access_review_items (review_id, user_id, user_email, client_id, app_name, decision)
             VALUES (?, ?, ?, ?, ?, 'pending')
             ON CONFLICT (review_id, user_id, client_id) DO NOTHING`,
            [reviewId, user.id, user.email || user.username || null, app.clientId, app.name],
          );
        }
        done += 1;
      }
      await execute(
        "UPDATE review_snapshot_jobs SET users_done = ?, total_users = ?, updated_at = ? WHERE review_id = ?",
        [done, done, Date.now(), reviewId],
      );
      if (page.length < batchSize) break;
    }

    await execute("UPDATE access_reviews SET status = 'open' WHERE id = ?", [reviewId]);
    await execute(
      "UPDATE review_snapshot_jobs SET state = 'done', users_done = ?, total_users = ?, updated_at = ? WHERE review_id = ?",
      [done, done, Date.now(), reviewId],
    );
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "snapshot failed";
    await execute("UPDATE review_snapshot_jobs SET state = 'failed', error = ?, updated_at = ? WHERE review_id = ?", [
      message,
      Date.now(),
      reviewId,
    ]);
    throw error;
  }
}

export async function listReviews(): Promise<ReviewSummary[]> {
  const rows = await query<{
    id: number | string;
    name: string;
    status: ReviewStatus;
    created_by: string | null;
    created_at: number;
    due_at: number | null;
    closed_at: number | null;
    reviewer_id: string | null;
    reviewer_email: string | null;
    last_reminder_at: number | null;
    total: number | string;
    pending: number | string;
    revoked: number | string;
  }>(
    `SELECT r.*,
      COUNT(i.id) AS total,
      SUM(CASE WHEN i.decision = 'pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN i.decision = 'revoke' THEN 1 ELSE 0 END) AS revoked
     FROM access_reviews r
     LEFT JOIN access_review_items i ON i.review_id = r.id
     WHERE r.workspace_id = ?
     GROUP BY r.id
     ORDER BY r.created_at DESC`,
    [currentWorkspaceId()],
  );
  return rows.map((row) => ({
    ...row,
    total: Number(row.total || 0),
    pending: Number(row.pending || 0),
    revoked: Number(row.revoked || 0),
  }));
}

export async function getReview(id: number | string): Promise<(AccessReview & { items: ReviewItem[]; job?: SnapshotJob }) | null> {
  const rows = await query<AccessReview>(
    "SELECT * FROM access_reviews WHERE id = ? AND workspace_id = ?",
    [id, currentWorkspaceId()],
  );
  if (!rows[0]) return null;
  const items = await query<ReviewItem>(
    "SELECT * FROM access_review_items WHERE review_id = ? ORDER BY user_email ASC, app_name ASC",
    [id],
  );
  const jobs = await query<SnapshotJob>("SELECT * FROM review_snapshot_jobs WHERE review_id = ?", [id]);
  return { ...rows[0], items, job: jobs[0] };
}

export async function getReviewForExport(id: number | string): Promise<(AccessReview & { items: ReviewItem[] }) | null> {
  const review = await getReview(id);
  if (!review) return null;
  return review;
}

export async function remindReview(id: number | string): Promise<{ ok: boolean; reason?: string }> {
  const review = await getReview(id);
  if (!review || review.status !== "open") return { ok: false, reason: "review is not open" };
  if (!review.reviewer_email) return { ok: false, reason: "reviewer has no e-mail" };
  const pending = review.items.filter((item) => item.decision === "pending").length;
  const sent = await sendMail({
    to: review.reviewer_email,
    subject: `Access review reminder: ${review.name}`,
    text: `You are the reviewer for "${review.name}". ${pending} of ${review.items.length} entitlements are still pending. Open the campaign to keep or revoke access.`,
  });
  if (!sent) return { ok: false, reason: "SMTP is not configured" };
  await execute("UPDATE access_reviews SET last_reminder_at = ? WHERE id = ?", [Date.now(), id]);
  return { ok: true };
}

export async function decideReviewItem(input: {
  reviewId: number | string;
  itemId: number | string;
  decision: "keep" | "revoke";
  actor: string;
}): Promise<ReviewItem | null> {
  const rows = await query<ReviewItem & { review_status: ReviewStatus }>(
    `SELECT i.*, r.status AS review_status
     FROM access_review_items i JOIN access_reviews r ON r.id = i.review_id
     WHERE i.id = ? AND i.review_id = ? AND r.workspace_id = ?`,
    [input.itemId, input.reviewId, currentWorkspaceId()],
  );
  const item = rows[0];
  if (!item || item.review_status !== "open" || item.decision !== "pending") return null;

  if (input.decision === "revoke") {
    const app = (await appDefinitions()).find((candidate) => candidate.clientId === item.client_id);
    if (!app) throw new Error("Application no longer exists");
    await revokeAppAccess(item.user_id, app);
  }
  await execute(
    "UPDATE access_review_items SET decision = ?, decided_by = ?, decided_at = ? WHERE id = ?",
    [input.decision, input.actor, Date.now(), input.itemId],
  );
  return { ...item, decision: input.decision, decided_by: input.actor, decided_at: Date.now() };
}

export async function closeReview(id: number | string): Promise<{ ok: boolean; pending: number }> {
  const rows = await query<{ status: string; pending: number | string }>(
    `SELECT r.status, COUNT(i.id) AS pending
     FROM access_reviews r
     LEFT JOIN access_review_items i ON i.review_id = r.id AND i.decision = 'pending'
     WHERE r.id = ? AND r.workspace_id = ?
     GROUP BY r.id`,
    [id, currentWorkspaceId()],
  );
  const row = rows[0];
  if (!row || row.status !== "open") return { ok: false, pending: Number(row?.pending || 0) };
  const pending = Number(row.pending || 0);
  if (pending > 0) return { ok: false, pending };
  await execute("UPDATE access_reviews SET status = 'closed', closed_at = ? WHERE id = ? AND workspace_id = ?", [
    Date.now(),
    id,
    currentWorkspaceId(),
  ]);
  return { ok: true, pending: 0 };
}
