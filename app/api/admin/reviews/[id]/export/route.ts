import { getSession } from "@/lib/session";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { getReviewForExport } from "@/lib/reviews";
import { recordAudit } from "@/lib/audit";
import { formatDate } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !(await isWorkspaceAdmin(session))) {
    return Response.json({ error: "Admin access required" }, { status: 403 });
  }
  const { id } = await params;
  const review = await getReviewForExport(id);
  if (!review) return Response.json({ error: "Review not found" }, { status: 404 });

  const rows = [
    ["Campaign", review.name],
    ["Status", review.status],
    ["Created", formatDate(review.created_at)],
    ["Due", review.due_at ? formatDate(review.due_at) : ""],
    ["Reviewer", review.reviewer_email || ""],
    ["Entitlements", String(review.items.length)],
    [],
    ["Person", "E-mail", "Application", "Decision", "Decided by", "Decided at"],
    ...review.items.map((item) => [
      item.user_id,
      item.user_email || "",
      item.app_name || item.client_id,
      item.decision,
      item.decided_by || "",
      item.decided_at ? formatDate(item.decided_at) : "",
    ]),
  ];
  const csv = rows.map((row) => row.map(cell).join(",")).join("\r\n");
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    targetId: String(review.id),
    action: "admin.review.export",
    result: "ok",
  });
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="access-review-${review.id}.csv"`,
      "cache-control": "no-store",
    },
  });
}
