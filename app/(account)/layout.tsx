import { AppShell } from "@/components/app-shell";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  return <AppShell session={session}>{children}</AppShell>;
}
