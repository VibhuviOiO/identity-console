import {
  assertCsrf,
  errorResponse,
  formDataOrThrow,
  getIp,
  HttpError,
  redirectTo,
  stringField,
} from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { appDefinitions } from "@/lib/apps";
import { addWorkspaceMember, isWorkspaceAdmin } from "@/lib/workspace";
import {
  createUser,
  findUserByEmail,
  sendInviteEmail,
  setAppAccess,
  setClientRole,
} from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";
import { getMfaPolicy } from "@/lib/policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    if (!(await isWorkspaceAdmin(session))) throw new HttpError(403, "Admin access required");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);

    const ip = getIp(request);
    const limit = await rateLimit(`admin:invite:${ip}:${session.userId}`, 10, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many invitations" }, { status: 429 });

    const email = stringField(form, "email", 254).toLowerCase();
    const firstName = stringField(form, "firstName", 80);
    const lastName = stringField(form, "lastName", 80);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Invalid e-mail address");
    if (!firstName || !lastName) throw new HttpError(400, "First and last name are required");
    if (await findUserByEmail(email)) return redirectTo("/manage?error=exists");

    const user = await createUser({ email, firstName, lastName });
    await addWorkspaceMember(user.id, form.get("admin") === "on" ? "admin" : "member");
    const policy = await getMfaPolicy();
    const includeMfa = policy.scope === "all" || (policy.scope === "admins" && form.get("admin") === "on");
    await sendInviteEmail(user.id, includeMfa);

    const requested = new Set(form.getAll("apps").map((value) => String(value)));
    for (const app of await appDefinitions()) {
      if (requested.has(app.id)) await setAppAccess(user.id, app, true);
    }
    if (form.get("admin") === "on") {
      await setClientRole(user.id, "regulsoft-account", "admin", true);
    }

    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      targetId: user.id,
      targetEmail: email,
      action: "admin.user.invite",
      result: "ok",
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
      metadata: {
        apps: (await appDefinitions()).filter((app) => requested.has(app.id)).map((app) => app.id),
        admin: form.get("admin") === "on",
        mfaRequired: includeMfa,
      },
    });
    return redirectTo("/manage?ok=invite");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("Admin invite failed", error);
    return redirectTo("/manage?error=1");
  }
}
