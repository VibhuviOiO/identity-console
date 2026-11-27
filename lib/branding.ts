import "server-only";
import { execute, query } from "./db";
import { currentWorkspaceId, currentWorkspaceName } from "./workspace";

export type Branding = {
  name: string;
  tagline: string;
  logoUrl: string;
  primaryColor: string;
  supportUrl: string;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function defaultBranding(): Branding {
  return {
    name: process.env.BRAND_NAME || currentWorkspaceName() || "Identity Console for Keycloak",
    tagline: process.env.BRAND_TAGLINE || "One account. Every product.",
    logoUrl: process.env.BRAND_LOGO_URL || "",
    primaryColor: HEX.test(process.env.BRAND_COLOR || "") ? process.env.BRAND_COLOR! : "#0f6b5c",
    supportUrl: process.env.BRAND_SUPPORT_URL || "",
  };
}

export async function getBranding(): Promise<Branding> {
  try {
    const rows = await query<{
      brand_name: string;
      tagline: string | null;
      logo_url: string | null;
      primary_color: string;
      support_url: string | null;
    }>(
      "SELECT brand_name, tagline, logo_url, primary_color, support_url FROM branding_settings WHERE workspace_id = ?",
      [currentWorkspaceId()],
    );
    const row = rows[0];
    if (!row) return defaultBranding();
    return {
      name: row.brand_name || defaultBranding().name,
      tagline: row.tagline || defaultBranding().tagline,
      logoUrl: row.logo_url || "",
      primaryColor: HEX.test(row.primary_color) ? row.primary_color : defaultBranding().primaryColor,
      supportUrl: row.support_url || "",
    };
  } catch {
    return defaultBranding();
  }
}

export async function setBranding(input: Branding, actor: string): Promise<void> {
  const branding = {
    ...input,
    name: input.name.trim().slice(0, 80),
    tagline: input.tagline.trim().slice(0, 160),
    logoUrl: input.logoUrl.trim().slice(0, 500),
    primaryColor: HEX.test(input.primaryColor) ? input.primaryColor : defaultBranding().primaryColor,
    supportUrl: input.supportUrl.trim().slice(0, 500),
  };
  await execute(
    `INSERT INTO branding_settings (workspace_id, brand_name, tagline, logo_url, primary_color, support_url, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (workspace_id) DO UPDATE SET
       brand_name = ?, tagline = ?, logo_url = ?, primary_color = ?, support_url = ?, updated_at = ?, updated_by = ?`,
    [
      currentWorkspaceId(), branding.name, branding.tagline, branding.logoUrl, branding.primaryColor, branding.supportUrl, Date.now(), actor,
      branding.name, branding.tagline, branding.logoUrl, branding.primaryColor, branding.supportUrl, Date.now(), actor,
    ],
  );
}

export async function clearBranding(): Promise<void> {
  await execute("DELETE FROM branding_settings WHERE workspace_id = ?", [currentWorkspaceId()]);
}
