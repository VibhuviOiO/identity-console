import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <section className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-red-50 text-red-600">
          <ShieldAlert className="size-6" />
        </span>
        <h1 className="mt-4 text-xl font-semibold">Admin access required</h1>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">
          You are signed in, but you do not have the admin role for this workspace.
        </p>
        <Link href="/overview" className={buttonClass("default", "lg", "mt-6 w-full")}>Back to overview</Link>
      </section>
    </main>
  );
}
