import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HttpError,
  assertCsrf,
  assertOrigin,
  errorResponse,
  formDataOrThrow,
  getIp,
  redirectTo,
  stringField,
} from "../lib/http";

const APP_ORIGIN = "http://localhost:3000";

function request(path = "/", init: RequestInit = {}): Request {
  return new Request(`${APP_ORIGIN}${path}`, init);
}

function expectHttpError(fn: () => unknown, status: number): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(status);
    return;
  }
  throw new Error(`Expected an HttpError with status ${status}`);
}

describe("getIp", () => {
  it("uses the first address in x-forwarded-for", () => {
    const req = request("/", { headers: { "x-forwarded-for": " 203.0.113.9 , 10.0.0.1" } });
    expect(getIp(req)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip", () => {
    const req = request("/", { headers: { "x-real-ip": "198.51.100.7" } });
    expect(getIp(req)).toBe("198.51.100.7");
  });

  it("falls back to loopback when no proxy header is present", () => {
    expect(getIp(request())).toBe("127.0.0.1");
  });
});

describe("assertOrigin", () => {
  it("accepts the configured application origin", () => {
    expect(() => assertOrigin(request("/", { headers: { origin: APP_ORIGIN } }))).not.toThrow();
  });

  it("rejects an external origin", () => {
    expectHttpError(
      () => assertOrigin(request("/", { headers: { origin: "https://evil.example" } })),
      403,
    );
  });

  it("rejects a missing origin", () => {
    expectHttpError(() => assertOrigin(request()), 403);
  });

  it("rejects an origin that only looks similar", () => {
    expectHttpError(
      () => assertOrigin(request("/", { headers: { origin: "http://localhost:3000.evil.example" } })),
      403,
    );
    expectHttpError(
      () => assertOrigin(request("/", { headers: { origin: "http://localhost:3001" } })),
      403,
    );
  });
});

describe("assertCsrf", () => {
  it("accepts a matching token from the configured origin", () => {
    const form = new FormData();
    form.set("csrf", "token-123");
    expect(() =>
      assertCsrf(request("/", { headers: { origin: APP_ORIGIN } }), "token-123", form),
    ).not.toThrow();
  });

  it("rejects a mismatched token", () => {
    const form = new FormData();
    form.set("csrf", "attacker-token");
    expectHttpError(
      () => assertCsrf(request("/", { headers: { origin: APP_ORIGIN } }), "token-123", form),
      403,
    );
  });

  it("rejects a missing token", () => {
    expectHttpError(
      () => assertCsrf(request("/", { headers: { origin: APP_ORIGIN } }), "token-123", new FormData()),
      403,
    );
  });

  it("rejects a correct token submitted from an external origin", () => {
    const form = new FormData();
    form.set("csrf", "token-123");
    expectHttpError(
      () => assertCsrf(request("/", { headers: { origin: "https://evil.example" } }), "token-123", form),
      403,
    );
  });
});

describe("formDataOrThrow", () => {
  it("parses an urlencoded form body", async () => {
    const body = new URLSearchParams({ name: "Ada" }).toString();
    const form = await formDataOrThrow(
      request("/", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      }),
    );
    expect(form.get("name")).toBe("Ada");
  });

  it("parses a multipart form body", async () => {
    const body = new FormData();
    body.set("name", "Ada");
    const form = await formDataOrThrow(
      request("/", { method: "POST", body }),
    );
    expect(form.get("name")).toBe("Ada");
  });

  it("rejects a missing content type", async () => {
    await expect(
      formDataOrThrow(request("/", { method: "POST" })),
    ).rejects.toBeInstanceOf(HttpError);
  });

  it("rejects a non-form content type", async () => {
    await expect(
      formDataOrThrow(
        request("/", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        }),
      ),
    ).rejects.toBeInstanceOf(HttpError);
  });
});

describe("stringField", () => {
  const form = new FormData();
  form.set("name", "  Ada Lovelace  ");
  form.set("long", "abcdefghij");

  it("trims the submitted value", () => {
    expect(stringField(form, "name")).toBe("Ada Lovelace");
  });

  it("truncates to the requested maximum", () => {
    expect(stringField(form, "long", 4)).toBe("abcd");
  });

  it("returns an empty string for a missing field", () => {
    expect(stringField(form, "missing")).toBe("");
  });
});

describe("redirectTo", () => {
  it("redirects to an application-relative path with status 303", () => {
    const response = redirectTo("/security");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${APP_ORIGIN}/security`);
  });
});

describe("errorResponse", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serialises an HttpError with its status", async () => {
    const response = errorResponse(new HttpError(403, "CSRF check failed"));
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "CSRF check failed" });
  });

  it("does not leak unexpected error details", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = errorResponse(new Error("connection string leaked"));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Unexpected error" });
    expect(logged).toHaveBeenCalledOnce();
  });
});

import { safeReturnTo } from "../lib/http";

describe("safeReturnTo", () => {
  const base = "https://account.example.com";
  it("accepts a local path", () => {
    expect(safeReturnTo("/manage/reviews", base)).toBe("/manage/reviews");
  });
  it("rejects protocol-relative and external URLs", () => {
    expect(safeReturnTo("//evil.example", base)).toBe("/overview");
    expect(safeReturnTo("https://evil.example/", base)).toBe("/overview");
  });
  it("rejects the backslash normalization bypass", () => {
    expect(safeReturnTo("/\\evil.example", base)).toBe("/overview");
  });
  it("rejects an invalid base safely", () => {
    expect(safeReturnTo("/manage", "not a url")).toBe("/overview");
  });
});
