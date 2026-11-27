import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export function appUrl(): string {
  return required("APP_URL").replace(/\/+$/, "");
}

export function issuer(): string {
  return required("KEYCLOAK_ISSUER").replace(/\/+$/, "");
}

export function realm(): string {
  const path = new URL(issuer()).pathname.split("/").filter(Boolean);
  const index = path.lastIndexOf("realms");
  if (index === -1 || !path[index + 1]) throw new Error("KEYCLOAK_ISSUER must contain /realms/<realm>");
  return path[index + 1];
}

export function clientId(): string {
  return required("KEYCLOAK_CLIENT_ID");
}

export function clientSecret(): string {
  return required("KEYCLOAK_CLIENT_SECRET");
}

export function adminClientId(): string {
  return required("KEYCLOAK_ADMIN_CLIENT_ID");
}

export function adminClientSecret(): string {
  return required("KEYCLOAK_ADMIN_CLIENT_SECRET");
}

export function sessionSecret(): string {
  return required("SESSION_SECRET");
}

export function workspaceName(): string {
  return process.env.WORKSPACE_NAME || "Regulsoft ID";
}

export function firstOwnerEmail(): string {
  return (process.env.FIRST_OWNER_EMAIL || "").trim().toLowerCase();
}
