import { assertCsrf, errorResponse, formDataOrThrow, getIp, HttpError, redirectTo, stringField } from "@/lib/http";
import { execute } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { countWorkspaceOwners, isWorkspaceAdmin, isWorkspaceMember, removeWorkspaceMember, setWorkspaceRole, workspaceRole } from "@/lib/workspace";
import { deleteUser, getUser, logoutUser, updateUser } from "@/lib/keycloak-admin";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const roles = new Set(["member", "admin", "owner"]);

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return redirectTo("/signed-out");
    if (!(await isWorkspaceAdmin(session))) throw new HttpError(403, "Admin access required");
    const form = await formDataOrThrow(request);
    assertCsrf(request, session.csrfToken, form);
    const userId = stringField(form, "userId", 200);
    const action = stringField(form, "action", 20);
    if (!userId) throw new HttpError(400, "Missing user");
    if (userId === session.userId) throw new HttpError(400, "You cannot change your own role, disable yourself, or delete yourself");
    const target = await getUser(userId);
    if (!(await isWorkspaceMember(userId))) throw new HttpError(403, "Target is outside this workspace");

    const actorRole = await workspaceRole(session.userId);
    const targetRole = await workspaceRole(userId);
    if (actorRole === "admin" && targetRole !== "member") {
      throw new HttpError(403, "Only an owner can change another admin or owner");
    }
    const owners = await countWorkspaceOwners();
    if (targetRole === "owner" && owners <= 1 && action !== "role") {
      throw new HttpError(409, "The last owner cannot be disabled or deleted");
    }

    const ip = getIp(request);
    const limit = await rateLimit(`admin:user:${ip}:${session.userId}`, 10, 60_000);
    if (!limit.ok) return Response.json({ error: "Too many user changes" }, { status: 429 });

    if (action === "role") {
      const role = stringField(form, "role", 20) as "member" | "admin" | "owner";
      if (!roles.has(role)) throw new HttpError(400, "Invalid role");
      if (role === "owner" && actorRole !== "owner") throw new HttpError(403, "Only an owner can appoint an owner");
      if (targetRole === "owner" && role !== "owner" && owners <= 1) {
        throw new HttpError(409, "The last owner cannot be demoted");
      }
      await setWorkspaceRole(userId, role);
      await recordAudit({
        actorId: session.userId, actorEmail: session.email, targetId: userId, targetEmail: target.email,
        action: "admin.user.role", result: "ok", ip,
        userAgent: request.headers.get("user-agent") || undefined,
        metadata: { from: targetRole || "member", to: role },
      });
      return redirectTo("/manage?ok=role");
    }

    if (action === "disable" || action === "enable") {
      const enabled = action === "enable";
      await updateUser(userId, { enabled });
      if (!enabled) await logoutUser(userId);
      await recordAudit({
        actorId: session.userId, actorEmail: session.email, targetId: userId, targetEmail: target.email,
        action: enabled ? "admin.user.enable" : "admin.user.disable", result: "ok", ip,
        userAgent: request.headers.get("user-agent") || undefined,
      });
      return redirectTo(`/manage?ok=${action}d`);
    }

    if (action === "delete") {
      if (targetRole === "owner" && owners <= 1) throw new HttpError(409, "The last owner cannot be deleted");
      await deleteUser(userId);
      await removeWorkspaceMember(userId);
      await execute("DELETE FROM sessions WHERE user_id = ?", [userId]);
      await execute("DELETE FROM access_requests WHERE user_id = ?", [userId]);
      await recordAudit({
        actorId: session.userId, actorEmail: session.email, targetId: userId, targetEmail: target.email,
        action: "admin.user.delete", result: "ok", ip,
        userAgent: request.headers.get("user-agent") || undefined,
      });
      return redirectTo("/manage?ok=deleted");
    }

    throw new HttpError(400, "Unknown user action");
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("User lifecycle failed", error);
    return redirectTo("/manage?error=user");
  }
}
