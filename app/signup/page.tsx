import Link from "next/link";
import { getBranding } from "@/lib/branding";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const branding = await getBranding();
  const { ok, error } = await searchParams;
  const enabled = process.env.ALLOW_SELF_SIGNUP === "true";
  const domains = (process.env.SIGNUP_EMAIL_DOMAINS || "").trim();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted-foreground)]">{branding.name}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Create your account</h1>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">{branding.tagline}</p>
      </div>

      {!enabled ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
          <h2 className="text-base font-semibold">Invite only</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">Self signup is disabled. Ask a workspace owner or admin to invite you.</p>
          <Link href="/api/auth/login" className="mt-4 inline-flex text-sm font-medium text-[var(--primary)] underline">Sign in</Link>
        </div>
      ) : ok ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-sm text-emerald-800">
          <h2 className="text-base font-semibold">Check your e-mail</h2>
          <p className="mt-2">We sent an activation link. Set a password and verify your e-mail to finish.</p>
          <Link href="/api/auth/login" className="mt-4 inline-block underline">Back to sign in</Link>
        </div>
      ) : (
        <form method="post" action="/api/account/signup" className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="firstName" className="mb-1 block text-xs font-medium">First name</label><input id="firstName" name="firstName" required maxLength={80} className="h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm" /></div>
              <div><label htmlFor="lastName" className="mb-1 block text-xs font-medium">Last name</label><input id="lastName" name="lastName" required maxLength={80} className="h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm" /></div>
            </div>
            <div><label htmlFor="email" className="mb-1 block text-xs font-medium">Work e-mail</label><input id="email" name="email" type="email" required maxLength={254} className="h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm" />{domains ? <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">Allowed domains: {domains}</p> : null}</div>
            <div className="absolute -left-[9999px]" aria-hidden="true"><label htmlFor="company">Company</label><input id="company" name="company" tabIndex={-1} autoComplete="off" /></div>
            <button type="submit" className="inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold text-white" style={{ background: branding.primaryColor }}>Create account</button>
            <p className="text-[11px] text-[var(--muted-foreground)]">By continuing you agree to your organisation&apos;s acceptable-use and privacy policy.</p>
            <p className="text-xs">Already have an account? <Link href="/api/auth/login" className="text-[var(--primary)] underline">Sign in</Link></p>
          </div>
        </form>
      )}
      {error ? <p className="mt-4 text-sm text-red-700">Could not create the account. Check the details or ask an admin.</p> : null}
    </main>
  );
}
