import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { getSession } from "@/lib/session";
import { getBranding } from "@/lib/branding";

export const dynamic = "force-dynamic";

export default async function SignedOutPage() {
  const session = await getSession();
  if (session) redirect("/overview");
  const branding = await getBranding();
  const selfSignup = process.env.ALLOW_SELF_SIGNUP === "true";

  return (
    <main className="surface-grid flex min-h-screen items-center justify-center px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-xl shadow-slate-900/5">
        <div className="mb-8 flex items-center gap-3">
          {branding.logoUrl ? <img src={branding.logoUrl} alt="" className="size-11 rounded-2xl object-contain" /> : <span className="grid size-11 place-items-center rounded-2xl bg-[var(--primary)] text-xs font-bold text-white">IC</span>}
          <div>
            <p className="text-sm font-semibold">{branding.name}</p>
            <p className="text-xs text-[var(--muted-foreground)]">{branding.tagline}</p>
          </div>
        </div>
        <span className="mb-4 grid size-10 place-items-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary-strong)]">
          <ShieldCheck className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">You are signed out</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">
          Sign in with your {branding.name} account to manage your profile, security, sessions and connected apps.
        </p>
        <Link href="/api/auth/login" className={buttonClass("default", "lg", "mt-6 w-full")}>
          Sign in
          <ArrowRight className="size-4" />
        </Link>
        <p className="mt-4 text-center text-xs">
          {selfSignup ? (
            <Link href="/signup" className="font-medium text-[var(--primary)] underline">Create an account</Link>
          ) : (
            <span className="text-[var(--muted-foreground)]">Accounts are invite-only. Ask an administrator for an invitation.</span>
          )}
        </p>
        <p className="mt-4 text-center text-[11px] text-[var(--muted-foreground)]">
          Secured by Keycloak · OIDC authorization code + PKCE
        </p>
      </section>
    </main>
  );
}
