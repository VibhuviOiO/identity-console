import { describe, expect, it } from "vitest";
import { decodeAuditCursor, encodeAuditCursor, type AuditEvent } from "../lib/audit";
import { decodeMemberCursor, encodeMemberCursor } from "../lib/workspace";

function base64url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

// Structurally invalid payloads. A paging cursor is attacker-controlled query
// state, so every one of these must decode to null instead of a partial cursor.
const MALFORMED = [
  "not-a-cursor",
  base64url("no-colon"),
  base64url(":42"),
  base64url("1700000000000:"),
  "!!!!",
  "",
] as const;

const auditEvent: AuditEvent = {
  id: 42,
  actor_id: "user-1",
  actor_email: "ada@example.test",
  target_id: null,
  target_email: null,
  action: "user.login",
  result: "ok",
  ip: "203.0.113.9",
  user_agent: "vitest",
  metadata_json: null,
  created_at: 1_700_000_000_123,
};

describe("audit cursor", () => {
  it("round-trips created_at and id", () => {
    expect(decodeAuditCursor(encodeAuditCursor(auditEvent))).toEqual({
      createdAt: 1_700_000_000_123,
      id: "42",
    });
  });

  it("round-trips a non-numeric id as a string", () => {
    const cursor = encodeAuditCursor({ ...auditEvent, id: "evt_01" });
    expect(decodeAuditCursor(cursor)).toEqual({ createdAt: 1_700_000_000_123, id: "evt_01" });
  });

  it("emits a URL-safe cursor without padding", () => {
    const cursor = encodeAuditCursor(auditEvent);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(cursor).not.toContain("=");
    expect(cursor).not.toContain(":");
  });

  it("returns null when the cursor is absent", () => {
    expect(decodeAuditCursor(undefined)).toBeNull();
    expect(decodeAuditCursor("")).toBeNull();
  });

  it("returns null for malformed cursors instead of a partial cursor", () => {
    for (const value of MALFORMED) {
      expect(decodeAuditCursor(value)).toBeNull();
    }
  });
});

describe("workspace member cursor", () => {
  it("round-trips created_at and user_id", () => {
    const cursor = encodeMemberCursor({ created_at: 1_700_000_000_123, user_id: "user-1" });
    expect(decodeMemberCursor(cursor)).toEqual({
      createdAt: 1_700_000_000_123,
      userId: "user-1",
    });
  });

  it("emits a URL-safe cursor without padding", () => {
    const cursor = encodeMemberCursor({ created_at: 1_700_000_000_123, user_id: "user-1" });
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(cursor).not.toContain("=");
    expect(cursor).not.toContain(":");
  });

  it("returns null when the cursor is absent", () => {
    expect(decodeMemberCursor(undefined)).toBeNull();
    expect(decodeMemberCursor("")).toBeNull();
  });

  it("returns null for malformed cursors instead of a partial cursor", () => {
    for (const value of MALFORMED) {
      expect(decodeMemberCursor(value)).toBeNull();
    }
  });
});
