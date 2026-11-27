import "server-only";
import { randomBytes } from "node:crypto";
import {
  adminClientId,
  adminClientSecret,
  issuer,
  realm,
} from "./env";
import { appDefinitions, type AppDefinition } from "./apps";
import { workspaceMembersPage, workspaceUserIds } from "./workspace";

type AdminToken = { token: string; expiresAt: number };
let tokenCache: AdminToken | null = null;

export type KeycloakUser = {
  id: string;
  username?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  enabled?: boolean;
  emailVerified?: boolean;
  requiredActions?: string[];
  createdTimestamp?: number;
};

export type KeycloakSession = {
  id: string;
  userId?: string;
  username?: string;
  ipAddress?: string;
  start?: number;
  lastAccess?: number;
  clients?: Record<string, string>;
};

export type KeycloakConsent = {
  clientId: string;
  clientName?: string;
  scopes?: string[];
  createdDate?: number;
  lastUpdatedDate?: number;
};

export type KeycloakCredential = {
  id: string;
  type: string;
  userLabel?: string;
  createdDate?: number;
};

export type KeycloakGroup = {
  id: string;
  name: string;
  path?: string;
};

async function adminToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 15_000) return tokenCache.token;
  const response = await fetch(`${issuer()}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: adminClientId(),
      client_secret: adminClientSecret(),
    }),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`Admin token failed: ${data.error_description || data.error || response.status}`);
  tokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(30, (data.expires_in ?? 60) - 30) * 1000,
  };
  return tokenCache.token;
}

async function adminFetchRaw(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await adminToken();
  const adminBase = new URL(issuer()).origin;
  const url = `${adminBase}/admin/realms/${realm()}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Admin API ${response.status} ${path}: ${body.slice(0, 200)}`);
  }
  return response;
}

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await adminFetchRaw(path, init);
  if (response.status === 204 || response.headers.get("content-length") === "0") return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function listUsersPage(first = 0, max = 100): Promise<KeycloakUser[]> {
  const users = await adminFetch<KeycloakUser[]>(
    `/users?first=${Math.max(0, first)}&max=${Math.min(100, Math.max(1, max))}&briefRepresentation=false`,
  );
  return users.sort((a, b) => (a.username || "").localeCompare(b.username || ""));
}

export async function listUsers(): Promise<KeycloakUser[]> {
  return listUsersPage(0, 100);
}

export async function listGroups(): Promise<KeycloakGroup[]> {
  const groups = await adminFetch<KeycloakGroup[]>("/groups?max=100&briefRepresentation=false");
  return groups.sort((a, b) => a.name.localeCompare(b.name));
}

export async function listGroupMembers(id: string): Promise<KeycloakUser[]> {
  return adminFetch<KeycloakUser[]>(`/groups/${encodeURIComponent(id)}/members?max=100`);
}

export async function listUserGroups(id: string): Promise<KeycloakGroup[]> {
  return adminFetch<KeycloakGroup[]>(`/users/${encodeURIComponent(id)}/groups?max=100`);
}

async function groupClientRoles(groupId: string, uuid: string): Promise<Array<{ id: string; name: string }>> {
  return adminFetch<Array<{ id: string; name: string }>>(
    `/groups/${encodeURIComponent(groupId)}/role-mappings/clients/${uuid}`,
  );
}

export async function createGroup(name: string): Promise<KeycloakGroup> {
  const response = await adminFetchRaw("/groups", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  const location = response.headers.get("location");
  const id = location ? location.split("/").filter(Boolean).pop() : undefined;
  if (!id) throw new Error("Group was created but no id was returned");
  return { id, name, path: `/${name}` };
}

export async function addGroupMember(groupId: string, userId: string): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(userId)}/groups/${encodeURIComponent(groupId)}`, {
    method: "PUT",
  });
}

export async function removeGroupMember(groupId: string, userId: string): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(userId)}/groups/${encodeURIComponent(groupId)}`, {
    method: "DELETE",
  });
}

export async function getUser(id: string): Promise<KeycloakUser> {
  try {
    return await adminFetch<KeycloakUser>(`/users/${encodeURIComponent(id)}`);
  } catch {
    // Older/scoped service accounts may reject the detail endpoint; fall back
    // to the list only for that compatibility case.
    const users = await listUsers();
    const user = users.find((item) => item.id === id);
    if (!user) throw new Error(`User ${id} not found`);
    return user;
  }
}

export async function resetMfa(id: string): Promise<number> {
  const credentials = await listCredentials(id);
  const mfa = credentials.filter((credential) => credential.type === "otp" || credential.type === "webauthn");
  for (const credential of mfa) {
    await adminFetch<void>(`/users/${encodeURIComponent(id)}/credentials/${encodeURIComponent(credential.id)}`, {
      method: "DELETE",
    });
  }
  return mfa.length;
}

export async function setRequiredAction(id: string, action: string, enabled: boolean): Promise<void> {
  let actions: string[] = [];
  try {
    const detail = await adminFetch<{ requiredActions?: string[] }>(`/users/${encodeURIComponent(id)}`);
    actions = detail.requiredActions || [];
  } catch {
    const user = await getUser(id);
    actions = user.requiredActions || [];
  }
  const next = new Set(actions);
  if (enabled) next.add(action);
  else next.delete(action);
  await updateUser(id, { requiredActions: [...next] });
}

export async function setMfaRequiredForUsers(
  required: boolean,
  scope: "off" | "admins" | "all" = "all",
): Promise<{ updated: number; failed: number }> {
  let users = await listUsers();
  if (required && scope === "admins") {
    const filtered = [];
    for (const user of users) {
      if (await userHasClientRole(user.id, "regulsoft-account", "admin")) filtered.push(user);
    }
    users = filtered;
  }
  let updated = 0;
  let failed = 0;
  for (let i = 0; i < users.length; i += 20) {
    const batch = users.slice(i, i + 20);
    const results = await Promise.allSettled(
      batch.map((user) => setRequiredAction(user.id, "CONFIGURE_TOTP", required)),
    );
    for (const result of results) {
      if (result.status === "fulfilled") updated += 1;
      else failed += 1;
    }
  }
  return { updated, failed };
}

export async function updateUser(id: string, fields: Partial<KeycloakUser>): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(fields),
  });
}

export async function listSessions(id: string): Promise<KeycloakSession[]> {
  return adminFetch<KeycloakSession[]>(`/users/${encodeURIComponent(id)}/sessions`);
}

export async function revokeSession(id: string, sessionId: string): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(id)}/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}

export async function listConsents(id: string): Promise<KeycloakConsent[]> {
  return adminFetch<KeycloakConsent[]>(`/users/${encodeURIComponent(id)}/consents`);
}

export async function revokeConsent(id: string, clientId: string): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(id)}/consents/${encodeURIComponent(clientId)}`, {
    method: "DELETE",
  });
}

export async function listCredentials(id: string): Promise<KeycloakCredential[]> {
  return adminFetch<KeycloakCredential[]>(`/users/${encodeURIComponent(id)}/credentials`);
}

export async function sendResetEmail(id: string): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(id)}/execute-actions-email?lifespan=259200`, {
    method: "PUT",
    body: JSON.stringify(["UPDATE_PASSWORD"]),
  });
}

export async function findUserByEmail(email: string): Promise<KeycloakUser | undefined> {
  const users = await listUsers();
  const normalized = email.trim().toLowerCase();
  return users.find((user) => (user.email || "").toLowerCase() === normalized || (user.username || "").toLowerCase() === normalized);
}

export async function createUser(input: {
  email: string;
  firstName: string;
  lastName: string;
  username?: string;
}): Promise<KeycloakUser> {
  const response = await adminFetchRaw("/users", {
    method: "POST",
    body: JSON.stringify({
      username: input.username || input.email,
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      enabled: true,
      emailVerified: false,
    }),
  });
  const location = response.headers.get("location");
  const id = location ? location.split("/").filter(Boolean).pop() : undefined;
  if (id) {
    return (
      (await listUsers()).find((user) => user.id === id) || {
        id,
        username: input.email,
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        enabled: true,
        emailVerified: false,
      }
    );
  }
  const created = await findUserByEmail(input.email);
  if (!created) throw new Error("User was created but could not be read back");
  return created;
}

export async function sendInviteEmail(id: string, includeMfa = false): Promise<void> {
  const actions = ["UPDATE_PASSWORD", "VERIFY_EMAIL"];
  if (includeMfa) actions.push("CONFIGURE_TOTP");
  await adminFetch<void>(`/users/${encodeURIComponent(id)}/execute-actions-email?lifespan=259200`, {
    method: "PUT",
    body: JSON.stringify(actions),
  });
}

export async function sendMfaSetupEmail(id: string): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(id)}/execute-actions-email?lifespan=259200`, {
    method: "PUT",
    body: JSON.stringify(["CONFIGURE_TOTP"]),
  });
}

export async function setClientRole(
  userId: string,
  clientId: string,
  roleName: string,
  granted: boolean,
): Promise<void> {
  const uuid = await clientUuid(clientId);
  const role = await adminFetch<unknown>(`/clients/${uuid}/roles/${encodeURIComponent(roleName)}`);
  await adminFetch<void>(`/users/${encodeURIComponent(userId)}/role-mappings/clients/${uuid}`, {
    method: granted ? "POST" : "DELETE",
    body: JSON.stringify([role]),
  });
}

export async function createSamlApplication(input: {
  clientId: string;
  name: string;
  baseUrl: string;
  description?: string;
}): Promise<{ id: string }> {
  const base = input.baseUrl.replace(/\/+$/, "");
  const body = {
    clientId: input.clientId,
    name: input.name,
    description: input.description || "",
    enabled: true,
    protocol: "saml",
    publicClient: false,
    frontchannelLogout: true,
    redirectUris: [`${base}/*`],
    attributes: {
      "saml_assertion_consumer_url_post": `${base}/`,
      "saml_single_logout_service_url_post": `${base}/`,
      "saml_name_id_format": "username",
      "saml_force_name_id_format": "false",
      "saml.client.signature": "false",
      "saml.server.signature": "false",
      "saml.assertion.signature": "false",
      "saml.authnstatement": "true",
    },
  };
  const response = await adminFetchRaw("/clients", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const location = response.headers.get("location");
  const id = location ? location.split("/").filter(Boolean).pop() : undefined;
  if (!id) throw new Error("SAML application was created but no id was returned");
  for (const role of ["viewer", "editor", "admin"]) {
    await adminFetch<void>(`/clients/${id}/roles`, {
      method: "POST",
      body: JSON.stringify({ name: role }),
    });
  }
  clientUuidCache.set(input.clientId, id);
  return { id };
}

export async function createOidcApplication(input: {
  clientId: string;
  name: string;
  baseUrl: string;
  description?: string;
  publicClient: boolean;
}): Promise<{ id: string; secret?: string }> {
  const base = input.baseUrl.replace(/\/+$/, "");
  const secret = input.publicClient ? undefined : randomBytes(24).toString("base64url");
  const body: Record<string, unknown> = {
    clientId: input.clientId,
    name: input.name,
    description: input.description || "",
    enabled: true,
    protocol: "openid-connect",
    publicClient: input.publicClient,
    standardFlowEnabled: true,
    implicitFlowEnabled: false,
    directAccessGrantsEnabled: false,
    serviceAccountsEnabled: false,
    rootUrl: base,
    baseUrl: `${base}/`,
    redirectUris: [`${base}/*`],
    webOrigins: [new URL(base).origin],
    attributes: {
      "pkce.code.challenge.method": "S256",
      "post.logout.redirect.uris": `${base}/*`,
    },
  };
  if (!input.publicClient) {
    body.clientAuthenticatorType = "client-secret";
    body.secret = secret;
  }
  const response = await adminFetchRaw("/clients", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const location = response.headers.get("location");
  const id = location ? location.split("/").filter(Boolean).pop() : undefined;
  if (!id) throw new Error("Application was created but no id was returned");

  for (const role of ["viewer", "editor", "admin"]) {
    await adminFetch<void>(`/clients/${id}/roles`, {
      method: "POST",
      body: JSON.stringify({ name: role }),
    });
  }
  clientUuidCache.set(input.clientId, id);
  return { id, secret };
}

const clientUuidCache = new Map<string, string>();
const roleCache = new Map<string, unknown>();

async function clientUuid(clientId: string): Promise<string> {
  const cached = clientUuidCache.get(clientId);
  if (cached) return cached;
  const clients = await adminFetch<Array<{ id: string; clientId: string }>>(
    `/clients?clientId=${encodeURIComponent(clientId)}`,
  );
  const client = clients.find((item) => item.clientId === clientId);
  if (!client) throw new Error(`Keycloak client ${clientId} not found`);
  clientUuidCache.set(clientId, client.id);
  return client.id;
}

async function viewerRole(app: AppDefinition): Promise<unknown> {
  const key = `${app.clientId}:viewer`;
  const cached = roleCache.get(key);
  if (cached) return cached;
  const uuid = await clientUuid(app.clientId);
  const role = await adminFetch<unknown>(
    `/clients/${uuid}/roles/viewer`,
  );
  roleCache.set(key, role);
  return role;
}

export async function userAppAccess(userId: string, app: AppDefinition): Promise<boolean> {
  for (const roleName of ["viewer", "editor", "admin"]) {
    if (await userHasClientRole(userId, app.clientId, roleName)) return true;
  }
  return false;
}

export async function setAppAccess(userId: string, app: AppDefinition, granted: boolean): Promise<void> {
  const uuid = await clientUuid(app.clientId);
  const role = await viewerRole(app);
  await adminFetch<void>(`/users/${encodeURIComponent(userId)}/role-mappings/clients/${uuid}`, {
    method: granted ? "POST" : "DELETE",
    body: JSON.stringify([role]),
  });
}

export async function revokeAppAccess(userId: string, app: AppDefinition): Promise<void> {
  const uuid = await clientUuid(app.clientId);
  const roles = await adminFetch<Array<{ id: string; name: string }>>(
    `/users/${encodeURIComponent(userId)}/role-mappings/clients/${uuid}`,
  );
  const removable = roles.filter((role) => ["viewer", "editor", "admin"].includes(role.name));
  if (removable.length > 0) {
    await adminFetch<void>(`/users/${encodeURIComponent(userId)}/role-mappings/clients/${uuid}`, {
      method: "DELETE",
      body: JSON.stringify(removable),
    });
  }
  // Group-derived roles are effective access too. Remove membership from groups that grant this client.
  const groups = await listUserGroups(userId);
  for (const group of groups) {
    const groupRoles = await groupClientRoles(group.id, uuid);
    if (groupRoles.some((role) => ["viewer", "editor", "admin"].includes(role.name))) {
      await removeGroupMember(group.id, userId);
    }
  }
}

export async function userHasClientRole(userId: string, clientId: string, roleName: string): Promise<boolean> {
  const uuid = await clientUuid(clientId);
  const direct = await adminFetch<Array<{ name: string }>>(
    `/users/${encodeURIComponent(userId)}/role-mappings/clients/${uuid}`,
  );
  if (direct.some((role) => role.name === roleName)) return true;
  const groups = await listUserGroups(userId);
  for (const group of groups) {
    const roles = await groupClientRoles(group.id, uuid);
    if (roles.some((role) => role.name === roleName)) return true;
  }
  return false;
}

export async function adminMatrixPage(limit = 25, cursor?: string): Promise<{
  rows: Array<{ user: KeycloakUser; access: Record<string, boolean>; mfa: boolean; admin: boolean; role: string }>;
  nextCursor: string | null;
}> {
  const page = await workspaceMembersPage(limit, cursor);
  const resolved = await Promise.all(page.rows.map((member) => getUser(member.user_id).catch(() => null)));
  const users = resolved.filter((user): user is KeycloakUser => Boolean(user));
  const apps = await appDefinitions();
  const roleById = new Map(page.rows.map((member) => [member.user_id, member.role]));
  const rows = [];
  for (const user of users) {
    const access: Record<string, boolean> = {};
    for (const app of apps) access[app.id] = await userAppAccess(user.id, app);
    const credentials = await listCredentials(user.id);
    rows.push({
      user,
      access,
      mfa: credentials.some((credential) => credential.type === "otp" || credential.type === "webauthn"),
      admin: await userHasClientRole(user.id, "regulsoft-account", "admin"),
      role: roleById.get(user.id) || "member",
    });
  }
  return { rows, nextCursor: page.nextCursor };
}

export async function adminMatrix(): Promise<
  Array<{ user: KeycloakUser; access: Record<string, boolean>; mfa: boolean; admin: boolean }>
> {
  return (await adminMatrixPage(100)).rows;
}

export function userName(user: KeycloakUser): string {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username || user.email || "User";
}

export type IdentityProvider = {
  alias: string;
  providerId: string;
  enabled: boolean;
  config?: Record<string, string>;
};

export async function listIdentityProviders(): Promise<IdentityProvider[]> {
  return adminFetch<IdentityProvider[]>("/identity-provider/instances");
}

export async function upsertIdentityProvider(input: {
  alias: string;
  providerId: string;
  clientId: string;
  clientSecret?: string;
  enabled: boolean;
}): Promise<void> {
  let existing: IdentityProvider | null = null;
  try {
    existing = await adminFetch<IdentityProvider>(`/identity-provider/instances/${encodeURIComponent(input.alias)}`);
  } catch {
    existing = null;
  }
  const config: Record<string, string> = {
    clientId: input.clientId,
    syncMode: "IMPORT",
    defaultScope: input.providerId === "github" ? "user:email" : "openid profile email",
    ...(existing?.config || {}),
  };
  if (input.clientSecret) config.clientSecret = input.clientSecret;
  const body = {
    alias: input.alias,
    providerId: input.providerId,
    enabled: input.enabled,
    trustEmail: true,
    storeToken: false,
    addReadTokenRoleOnCreate: false,
    linkOnly: false,
    firstBrokerLoginFlowAlias: "first broker login",
    config,
  };
  if (existing) {
    await adminFetch<void>(`/identity-provider/instances/${encodeURIComponent(input.alias)}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  } else {
    await adminFetch<void>("/identity-provider/instances", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }
}

export async function deleteUser(id: string): Promise<void> {
  await adminFetch<void>(`/users/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function logoutUser(id: string): Promise<void> {
  const sessions = await listSessions(id).catch(() => []);
  for (const session of sessions) {
    await revokeSession(id, session.id).catch(() => undefined);
  }
}

export async function updateRealmBranding(brand: { name: string; color: string; tagline: string; logoUrl: string }): Promise<void> {
  const body = JSON.stringify({
    brandName: brand.name,
    brandColor: brand.color,
    brandTagline: brand.tagline,
    brandLogoUrl: brand.logoUrl,
  });
  try {
    await adminFetch<void>("/localization/en", { method: "PUT", body });
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes(" 404 ")) throw error;
    await adminFetch<void>("/localization/en", { method: "POST", body });
  }
}

export async function clearRealmBranding(): Promise<void> {
  const body = JSON.stringify({ brandName: "", brandColor: "", brandTagline: "", brandLogoUrl: "" });
  try {
    await adminFetch<void>("/localization/en", { method: "PUT", body });
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes(" 404 ")) throw error;
    await adminFetch<void>("/localization/en", { method: "POST", body });
  }
}
