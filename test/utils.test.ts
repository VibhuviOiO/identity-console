import { describe, expect, it } from "vitest";
import { cn, formatDate, initials } from "../lib/utils";

// Intl renders the space before "am"/"pm" as a normal or a narrow no-break
// space depending on the ICU build. Normalise it so the assertion tests the
// date/time conversion, not the space character.
function normalizeSpaces(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, " ");
}

describe("formatDate", () => {
  it("formats a UTC timestamp in Asia/Kolkata", () => {
    expect(normalizeSpaces(formatDate(Date.UTC(2025, 10, 28, 12, 0)))).toBe("28 Nov 2025, 5:30 pm");
  });

  it("rolls over to the next IST day for a late-evening UTC timestamp", () => {
    expect(normalizeSpaces(formatDate(Date.UTC(2025, 10, 28, 18, 45)))).toBe("29 Nov 2025, 12:15 am");
  });

  it("accepts epoch milliseconds as a numeric string", () => {
    const timestamp = Date.UTC(2025, 10, 28, 12, 0);
    expect(normalizeSpaces(formatDate(String(timestamp)))).toBe("28 Nov 2025, 5:30 pm");
  });

  it("returns an em dash for missing values", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate(0)).toBe("—");
    expect(formatDate("")).toBe("—");
  });

  it("returns an em dash for unparseable values", () => {
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDate("2025-13-40")).toBe("—");
  });
});

describe("initials", () => {
  it("uses the first letter of the first two words", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("grace brewster hopper")).toBe("GB");
  });

  it("handles a single name", () => {
    expect(initials("Ada")).toBe("A");
  });

  it("ignores repeated and leading whitespace", () => {
    expect(initials("  ada   lovelace  ")).toBe("AL");
  });

  it("falls back to a question mark when no name is available", () => {
    expect(initials(null)).toBe("?");
    expect(initials(undefined)).toBe("?");
    expect(initials("")).toBe("?");
  });
});

describe("cn", () => {
  it("resolves conflicting Tailwind classes to the last one", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });

  it("keeps non-conflicting classes and drops falsy inputs", () => {
    expect(cn("text-sm", false, undefined, "font-bold")).toBe("text-sm font-bold");
  });

  it("supports object syntax", () => {
    expect(cn({ hidden: true, block: false })).toBe("hidden");
  });
});
