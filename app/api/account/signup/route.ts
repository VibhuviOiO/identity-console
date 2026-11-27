import { assertOrigin, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { currentWorkspaceId, addWorkspaceMember, workspaceMemberCount } from "@/lib/workspace";
import { getMfaPolicy } from "@/lib/policy";
import { createUser, findUserByEmail, sendInviteEmail } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function emailAllowed(email: string): boolean {
  const raw = (process.env.SIGNUP_EMAIL_DOMAINS || "").trim();
  if (!raw) return true;
  const domain = email.split("@").pop()?.toLowerCase() || "";
  return raw.split(",").map((item) => item.trim().toLowerCase().replace(/^@/, "")).filter(Boolean).includes(domain);
}

export async function POST(request: Request) {
  try {
    assertOrigin(request);
    if (process.env.ALLOW_SELF_SIGNUP !== "true") throw new HttpError(403, "Self signup is disabled");
    const form = await formDataOrThrow(request);
    if (stringField(form, "company", 100)) {
      return redirectTo("/signup?ok=1"); // honeypot
    }
    const firstName = stringField(form, "firstName", 80);
    const lastName = stringField(form, "lastName", 80);
    const email = stringField(form, "email", 254).toLowerCase();
    if (!firstName || !lastName || !email || !email.includes("@")) throw new HttpError(400, "Enter your name and a valid e-mail");
    if (!emailAllowed(email)) throw new HttpError(400, "This e-mail domain is not allowed");

    const ip = getIp(request);
    const limit = await rateLimit(`signup:${ip}`, 5, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many signup attempts" }, { status: 429 });

    const existing = await findUserByEmail(email);
    if (existing) return redirectTo("/signup?ok=1");

    const firstOwner = process.env.SIGNUP_AUTO_OWNER === "true" && (await workspaceMemberCount()) === 0;
    const user = await createUser({ firstName, lastName, email });
    await addWorkspaceMember(user.id, firstOwner ? "owner" : "member");
    const policy = await getMfaPolicy();
    const includeMfa = policy.scope === "all" || (policy.scope === "admins" && firstOwner);
    await sendInviteEmail(user.id, includeMfa);
    await recordAudit({
      actorId: null,
      actorEmail: null,
      targetId: user.id,
      targetEmail: email,
      action: "account.signup",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: { workspace: currentWorkspaceId(), firstOwner, mfaRequired: includeMfa },
    });
    return redirectTo("/signup?ok=1");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Signup failed", error);
    return redirectTo("/signup?error=1");
  }
}
