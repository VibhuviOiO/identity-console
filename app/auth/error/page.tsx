import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <section className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--danger)]">Sign-in failed</p>
        <h1 className="mt-2 text-xl font-semibold">We could not complete sign-in</h1>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">
          {error === "rate_limited"
            ? "Too many sign-in attempts. Wait a minute and try again."
            : "The identity provider returned an error. Try again, or contact your administrator."}
        </p>
        <Link href="/api/auth/login" className={buttonClass("default", "lg", "mt-6 w-full")}>Try again</Link>
        <Link href="/signed-out" className={buttonClass("ghost", "sm", "mt-2 w-full")}>Back</Link>
      </section>
    </main>
  );
}
