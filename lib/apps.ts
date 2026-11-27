import "server-only";
import type { JWTPayload } from "jose";
import { execute, query } from "./db";
import { seal, unseal } from "./crypto";
import { currentWorkspaceId } from "./workspace";

export type AppDefinition = {
  id: string;
  clientId: string;
  name: string;
  description: string;
  href: string;
  initial: string;
  accent: string;
  protocol: "oidc" | "saml";
  confidential: boolean;
};

const DEFAULT_APPS: AppDefinition[] = [
  {
    id: "rundeck",
    clientId: "rundeck",
    name: "Rundeck",
    description: "Jobs, schedules and run history.",
    href: process.env.RUNDECK_URL || "http://rundeck.regulsoft.com:8088",
    initial: "R",
    accent: "from-teal-500/15 to-teal-500/5 text-teal-700",
    protocol: "oidc",
    confidential: false,
  },
  {
    id: "jenkins",
    clientId: "jenkins",
    name: "Jenkins",
    description: "Pipelines, builds and deploy jobs.",
    href: process.env.JENKINS_URL || "http://jenkins.regulsoft.com:8088",
    initial: "J",
    accent: "from-orange-500/15 to-orange-500/5 text-orange-700",
    protocol: "oidc",
    confidential: false,
  },
  {
    id: "grafana",
    clientId: "grafana",
    name: "Grafana",
    description: "Dashboards, metrics and alerts.",
    href: process.env.GRAFANA_URL || "http://grafana.regulsoft.com:8088",
    initial: "G",
    accent: "from-yellow-500/15 to-yellow-500/5 text-yellow-700",
    protocol: "oidc",
    confidential: false,
  },
];

type AppRow = {
  client_id: string;
  name: string;
  description: string | null;
  href: string | null;
  initial: string | null;
  accent: string | null;
  protocol: string;
  confidential: number;
};

function mapRow(row: AppRow): AppDefinition {
  return {
    id: row.client_id,
    clientId: row.client_id,
    name: row.name,
    description: row.description || "",
    href: row.href || "#",
    initial: row.initial || row.name.slice(0, 1).toUpperCase(),
    accent: row.accent || "from-blue-500/15 to-blue-500/5 text-blue-700",
    protocol: row.protocol === "saml" ? "saml" : "oidc",
    confidential: Number(row.confidential) === 1,
  };
}

async function readApps(workspaceId: string): Promise<AppDefinition[]> {
  const rows = await query<AppRow>(
    "SELECT client_id, name, description, href, initial, accent, protocol, confidential FROM applications WHERE workspace_id = ? ORDER BY created_at ASC",
    [workspaceId],
  );
  return rows.map(mapRow);
}

export async function appDefinitions(workspaceId = currentWorkspaceId()): Promise<AppDefinition[]> {
  const rows = await readApps(workspaceId);
  if (rows.length > 0) return rows;
  for (const app of DEFAULT_APPS) {
    await execute(
      `INSERT INTO applications
        (client_id, name, description, href, initial, accent, protocol, confidential, created_at, workspace_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (client_id) DO NOTHING`,
      [app.clientId, app.name, app.description, app.href, app.initial, app.accent, app.protocol, app.confidential ? 1 : 0, Date.now(), workspaceId],
    );
  }
  return readApps(workspaceId);
}

export async function createApplicationRecord(input: {
  clientId: string;
  name: string;
  description?: string;
  href: string;
  protocol?: "oidc" | "saml";
  confidential?: boolean;
  secret?: string;
  workspaceId?: string;
}): Promise<AppDefinition> {
  await execute(
    `INSERT INTO applications
      (client_id, name, description, href, initial, accent, protocol, confidential, secret_enc, created_at, workspace_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.clientId,
      input.name,
      input.description || "",
      input.href,
      input.name.slice(0, 1).toUpperCase(),
      "from-blue-500/15 to-blue-500/5 text-blue-700",
      input.protocol || "oidc",
      input.confidential ? 1 : 0,
      input.secret ? seal(input.secret) : null,
      Date.now(),
      input.workspaceId || currentWorkspaceId(),
    ],
  );
  const app = (await readApps(input.workspaceId || currentWorkspaceId())).find((item) => item.clientId === input.clientId);
  if (!app) throw new Error("Application was written but could not be read back");
  return app;
}

export async function getApplicationSecret(clientId: string): Promise<string | null> {
  const row = await query<{ secret_enc: string | null }>(
    "SELECT secret_enc FROM applications WHERE client_id = ? AND workspace_id = ?",
    [clientId, currentWorkspaceId()],
  );
  return row[0]?.secret_enc ? unseal(row[0].secret_enc) : null;
}

export function rolesFor(claims: JWTPayload, clientId: string): string[] {
  const access = claims.resource_access as Record<string, { roles?: string[] }> | undefined;
  return access?.[clientId]?.roles ?? [];
}

export function canAccess(claims: JWTPayload, clientId: string): boolean {
  return rolesFor(claims, clientId).some((role) => ["viewer", "editor", "admin"].includes(role));
}

export async function visibleApps(claims: JWTPayload): Promise<AppDefinition[]> {
  return (await appDefinitions()).filter((app) => canAccess(claims, app.clientId));
}

export function isAdmin(claims: JWTPayload): boolean {
  return rolesFor(claims, "regulsoft-account").includes("admin") ||
    rolesFor(claims, "account-center").includes("admin");
}
