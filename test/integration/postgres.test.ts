import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const describeDb = url ? describe : describe.skip;

describeDb("Postgres workspace and audit isolation", () => {
  let execute: typeof import("../../lib/db").execute;
  let query: typeof import("../../lib/db").query;
  let closeStore: typeof import("../../lib/db").closeStore;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.WORKSPACE_ID = "integration-a";
    const db = await import("../../lib/db");
    execute = db.execute;
    query = db.query;
    closeStore = db.closeStore;
    await query("SELECT 1");
    for (const table of [
      "access_review_items",
      "review_snapshot_jobs",
      "access_reviews",
      "access_requests",
      "audit_events",
      "applications",
      "app_secret_reveals",
      "security_policies",
      "sessions",
      "workspace_members",
      "workspaces",
    ]) {
      await execute(`DELETE FROM ${table}`);
    }
    await execute("INSERT INTO workspaces (id, name, status, created_at) VALUES (?, ?, 'active', ?)", ["integration-a", "A", Date.now()]);
    await execute("INSERT INTO workspaces (id, name, status, created_at) VALUES (?, ?, 'active', ?)", ["integration-b", "B", Date.now()]);
  });

  afterAll(async () => {
    await closeStore();
  });

  it("scopes members and audit to the current workspace", async () => {
    await execute("INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)", ["integration-a", "alice", 1]);
    await execute("INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, 'member', ?)", ["integration-b", "bob", 1]);

    const members = await query<{ user_id: string }>("SELECT user_id FROM workspace_members WHERE workspace_id = ?", ["integration-a"]);
    expect(members.map((row) => row.user_id)).toEqual(["alice"]);

    const { recordAudit, listAuditPage } = await import("../../lib/audit");
    await recordAudit({ actorId: "alice", actorEmail: "alice@example.org", action: "test.a", result: "ok" });
    process.env.WORKSPACE_ID = "integration-b";
    await recordAudit({ actorId: "bob", actorEmail: "bob@example.org", action: "test.b", result: "ok" });
    process.env.WORKSPACE_ID = "integration-a";
    const page = await listAuditPage(10);
    expect(page.events.some((event) => event.action === "test.a")).toBe(true);
    expect(page.events.some((event) => event.action === "test.b")).toBe(false);

    process.env.WORKSPACE_ID = "integration-b";
    const pageB = await listAuditPage(10);
    expect(pageB.events.some((event) => event.action === "test.b")).toBe(true);
    expect(pageB.events.some((event) => event.action === "test.a")).toBe(false);
    process.env.WORKSPACE_ID = "integration-a";
  });

  it("paginates members and audit without offset", async () => {
    const { workspaceMembersPage } = await import("../../lib/workspace");
    for (let i = 0; i < 3; i++) {
      await execute("INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, 'member', ?)", ["integration-a", `user-${i}`, 1]);
    }
    const first = await workspaceMembersPage(2);
    expect(first.rows.length).toBe(2);
    expect(first.nextCursor).toBeTruthy();
    const second = await workspaceMembersPage(2, first.nextCursor || undefined);
    expect(second.rows.length).toBeGreaterThan(0);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.user_id)).size).toBe(first.rows.length + second.rows.length);
  });
});
