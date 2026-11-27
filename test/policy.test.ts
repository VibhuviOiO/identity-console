import { beforeEach, describe, expect, it, vi } from "vitest";

// policy.ts is a server module, but scope normalisation is pure. Replace the
// database adapter with a mock so the policy logic can be exercised without
// Postgres/SQLite (the real adapter is covered by the app, not by this suite).
const db = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
}));

vi.mock("../lib/db", () => db);

import { getMfaPolicy, setMfaPolicy } from "../lib/policy";

const storedRow = (scope: unknown) => ({
  mfa_required: scope === "off" ? 0 : 1,
  mfa_scope: scope,
  updated_at: 1_700_000_000_000,
  updated_by: "admin@example.test",
});

beforeEach(() => {
  db.query.mockReset();
  db.execute.mockReset();
  db.execute.mockResolvedValue(undefined);
});

describe("getMfaPolicy scope normalisation", () => {
  it("returns the all scope as MFA-required", async () => {
    db.query.mockResolvedValue([storedRow("all")]);
    await expect(getMfaPolicy()).resolves.toEqual({
      scope: "all",
      mfaRequired: true,
      updatedAt: 1_700_000_000_000,
      updatedBy: "admin@example.test",
    });
  });

  it("returns the admins scope as MFA-required", async () => {
    db.query.mockResolvedValue([storedRow("admins")]);
    await expect(getMfaPolicy()).resolves.toMatchObject({ scope: "admins", mfaRequired: true });
  });

  it("normalises an unknown stored scope to off", async () => {
    db.query.mockResolvedValue([storedRow("root")]);
    await expect(getMfaPolicy()).resolves.toMatchObject({ scope: "off", mfaRequired: false });
  });

  it("normalises a null stored scope to off", async () => {
    db.query.mockResolvedValue([storedRow(null)]);
    await expect(getMfaPolicy()).resolves.toMatchObject({ scope: "off", mfaRequired: false });
  });

  it("never enables MFA for an unrecognised scope", async () => {
    for (const scope of ["ALL", "all ", "owner", "", null]) {
      db.query.mockResolvedValue([storedRow(scope)]);
      await expect(getMfaPolicy()).resolves.toMatchObject({ mfaRequired: false });
    }
  });

  it("creates the disabled default policy when no row exists", async () => {
    db.query.mockResolvedValue([]);
    await expect(getMfaPolicy()).resolves.toEqual({
      scope: "off",
      mfaRequired: false,
      updatedAt: null,
      updatedBy: null,
    });
    expect(db.execute).toHaveBeenCalledOnce();
    expect(db.execute).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO security_policies"),
      ["test-workspace", expect.any(Number), null],
    );
  });
});

describe("setMfaPolicy", () => {
  it("stores the requested scope and derived required flag", async () => {
    await setMfaPolicy("admins", "admin@example.test");
    expect(db.execute).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO security_policies"),
      [
        "test-workspace",
        1,
        "admins",
        expect.any(Number),
        "admin@example.test",
        1,
        "admins",
        expect.any(Number),
        "admin@example.test",
      ],
    );
  });

  it("clears the required flag when disabling MFA", async () => {
    await setMfaPolicy("off", "admin@example.test");
    const params = db.execute.mock.calls[0][1] as unknown[];
    expect(params[1]).toBe(0);
    expect(params[5]).toBe(0);
  });
});
