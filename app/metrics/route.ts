import { query } from "@/lib/db";
import { currentWorkspaceId } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function line(name: string, value: number | string, labels?: Record<string, string>): string {
  const suffix = labels && Object.keys(labels).length
    ? `{${Object.entries(labels).map(([key, val]) => `${key}="${String(val).replace(/"/g, '\\"')}"`).join(",")}}`
    : "";
  return `${name}${suffix} ${value}`;
}

export async function GET(request: Request) {
  const token = process.env.METRICS_TOKEN;
  if (!token) return new Response("metrics disabled\n", { status: 404 });
  if (request.headers.get("authorization") !== `Bearer ${token}`) {
    return new Response("unauthorized\n", { status: 401, headers: { "www-authenticate": "Bearer" } });
  }

  const workspace = currentWorkspaceId();
  let dbUp = 1;
  let sessions = 0;
  let audit = 0;
  let pendingReviews = 0;
  let pendingRequests = 0;
  try {
    const rows = await query<{
      sessions: number;
      audit: number;
      pending_reviews: number;
      pending_requests: number;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM sessions) AS sessions,
        (SELECT COUNT(*) FROM audit_events WHERE workspace_id = ?) AS audit,
        (SELECT COUNT(*) FROM access_reviews WHERE workspace_id = ? AND status = 'open') AS pending_reviews,
        (SELECT COUNT(*) FROM access_requests WHERE workspace_id = ? AND status = 'pending') AS pending_requests`,
      [workspace, workspace, workspace],
    );
    const row = rows[0];
    sessions = Number(row?.sessions || 0);
    audit = Number(row?.audit || 0);
    pendingReviews = Number(row?.pending_reviews || 0);
    pendingRequests = Number(row?.pending_requests || 0);
  } catch {
    dbUp = 0;
  }

  const memory = process.memoryUsage();
  const body = [
    "# HELP identity_console_up Account Center process is serving requests",
    "# TYPE identity_console_up gauge",
    line("identity_console_up", 1),
    "# HELP identity_console_db_up Database query succeeded",
    "# TYPE identity_console_db_up gauge",
    line("identity_console_db_up", dbUp),
    "# HELP identity_console_sessions_total Stored sessions",
    "# TYPE identity_console_sessions_total gauge",
    line("identity_console_sessions_total", sessions),
    "# HELP identity_console_audit_events_total Audit events in this workspace",
    "# TYPE identity_console_audit_events_total gauge",
    line("identity_console_audit_events_total", audit, { workspace }),
    "# HELP identity_console_access_reviews_open Open access-review campaigns",
    "# TYPE identity_console_access_reviews_open gauge",
    line("identity_console_access_reviews_open", pendingReviews, { workspace }),
    "# HELP identity_console_access_requests_pending Pending access requests",
    "# TYPE identity_console_access_requests_pending gauge",
    line("identity_console_access_requests_pending", pendingRequests, { workspace }),
    "# HELP identity_console_process_uptime_seconds Process uptime",
    "# TYPE identity_console_process_uptime_seconds gauge",
    line("identity_console_process_uptime_seconds", Math.round(process.uptime())),
    "# HELP identity_console_process_resident_memory_bytes Resident memory",
    "# TYPE identity_console_process_resident_memory_bytes gauge",
    line("identity_console_process_resident_memory_bytes", memory.rss),
    "# HELP identity_console_process_heap_used_bytes Heap used",
    "# TYPE identity_console_process_heap_used_bytes gauge",
    line("identity_console_process_heap_used_bytes", memory.heapUsed),
  ].join("\n");

  return new Response(`${body}\n`, {
    headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" },
  });
}
