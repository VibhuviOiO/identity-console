import "server-only";
import { NextResponse } from "next/server";
import { appUrl } from "./env";
import { safeEqual } from "./crypto";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") || "127.0.0.1";
}

export function assertOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const expected = new URL(appUrl()).origin;
  if (!origin || origin !== expected) {
    throw new HttpError(403, "Origin check failed");
  }
}

export function assertCsrf(request: Request, expected: string, form: FormData): void {
  assertOrigin(request);
  const actual = String(form.get("csrf") || "");
  if (!actual || !safeEqual(actual, expected)) {
    throw new HttpError(403, "CSRF check failed");
  }
}

export async function formDataOrThrow(request: Request): Promise<FormData> {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("application/x-www-form-urlencoded") && !type.includes("multipart/form-data")) {
    throw new HttpError(415, "Expected a form submission");
  }
  return request.formData();
}

export function redirectTo(path: string): NextResponse {
  return NextResponse.redirect(new URL(path, appUrl()), 303);
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  return NextResponse.json({ error: "Unexpected error" }, { status: 500 });
}

export function stringField(form: FormData, name: string, max = 200): string {
  return String(form.get(name) || "").trim().slice(0, max);
}

export function safeReturnTo(value: string | null, base: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/overview";
  }
  try {
    const baseUrl = new URL(base);
    const target = new URL(value, baseUrl);
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/overview";
  }
}
