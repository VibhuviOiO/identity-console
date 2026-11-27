import Link from "next/link";
import { forbidden } from "next/navigation";
import { Palette } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { getBranding } from "@/lib/branding";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function BrandingPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { ok, error } = await searchParams;
  const branding = await getBranding();

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Branding"
        description="Company name, mark, colour and support link shown in the account center."
        action={<div className="flex flex-wrap gap-2">
          <Link href="/manage" className={buttonClass("outline", "sm")}>Back to admin</Link>
          <ConfirmDialog
            trigger="Reset to env"
            title="Reset branding to environment defaults?"
            description="Removes the workspace branding row and clears the Keycloak login localisation so BRAND_* environment values apply again."
            action="/api/admin/branding"
            csrf={session.csrfToken}
            fields={[{ name: "action", value: "reset" }]}
            confirmLabel="Reset branding"
          />
        </div>}
      />
      {ok === "reset" ? <Notice tone="success">Branding reset to environment defaults.</Notice> : ok ? <Notice tone="success">Branding updated.</Notice> : null}
      {error ? <Notice tone="danger">The branding could not be saved. Check the fields.</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Company identity</CardTitle><CardDescription>No vendor logo is used; this is your company.</CardDescription></CardHeader>
          <CardContent>
            <form method="post" action="/api/admin/branding" className="space-y-4">
              <input type="hidden" name="csrf" value={session.csrfToken} />
              <div>
                <Label htmlFor="name">Brand name</Label>
                <Input id="name" name="name" required maxLength={80} defaultValue={branding.name} />
              </div>
              <div>
                <Label htmlFor="tagline">Tagline</Label>
                <Input id="tagline" name="tagline" maxLength={160} defaultValue={branding.tagline} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="logoUrl">Logo URL</Label>
                  <Input id="logoUrl" name="logoUrl" type="url" maxLength={500} defaultValue={branding.logoUrl} placeholder="https://…/logo.svg" />
                </div>
                <div>
                  <Label htmlFor="primaryColor">Primary colour</Label>
                  <Input id="primaryColor" name="primaryColor" type="color" defaultValue={branding.primaryColor} className="h-10 w-full px-2" />
                </div>
              </div>
              <div>
                <Label htmlFor="supportUrl">Support URL</Label>
                <Input id="supportUrl" name="supportUrl" type="url" maxLength={500} defaultValue={branding.supportUrl} placeholder="https://help.example.com" />
              </div>
              <SubmitButton>Save branding</SubmitButton>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Palette className="size-4" /> Preview</CardTitle></CardHeader>
          <CardContent>
            <div className="rounded-xl border border-[var(--border)] p-4">
              <div className="flex items-center gap-3">
                {branding.logoUrl ? <img src={branding.logoUrl} alt="" className="size-10 rounded-xl object-contain" /> : <span className="grid size-10 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: branding.primaryColor }}>{branding.name.slice(0, 2).toUpperCase()}</span>}
                <div><p className="text-sm font-semibold">{branding.name}</p><p className="text-xs text-[var(--muted-foreground)]">{branding.tagline}</p></div>
              </div>
              <div className="mt-4 h-2 rounded-full" style={{ background: branding.primaryColor }} />
              {branding.supportUrl ? <p className="mt-3 text-xs"><a className="underline" href={branding.supportUrl}>Support</a></p> : null}
            </div>
            <p className="mt-3 text-[11px] text-[var(--muted-foreground)]">The Keycloak login page reads the same brand localization after saving.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "danger"; children: React.ReactNode }) {
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{children}</div>;
}
