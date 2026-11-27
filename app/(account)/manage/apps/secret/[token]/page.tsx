import Link from "next/link";
import { forbidden } from "next/navigation";
import { KeyRound } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { isWorkspaceAdmin } from "@/lib/workspace";
import { requireSession } from "@/lib/require-session";
import { consumeSecretReveal } from "@/lib/app-secret";
import { recordAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export default async function RevealSecretPage({ params }: { params: Promise<{ token: string }> }) {
  const session = await requireSession();
  if (!(await isWorkspaceAdmin(session))) forbidden();
  const { token } = await params;
  const revealed = await consumeSecretReveal(token);
  if (!revealed) {
    return (
      <>
        <PageHeader eyebrow="Applications" title="Secret unavailable" description="This one-time secret link is invalid, used or expired." />
        <Link href="/manage/apps" className={buttonClass("outline", "sm")}>Back to applications</Link>
      </>
    );
  }
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    targetId: revealed.clientId,
    action: "admin.application.secret.reveal",
    result: "ok",
    metadata: { clientId: revealed.clientId },
  });
  return (
    <>
      <PageHeader
        eyebrow="Applications"
        title="Client secret"
        description="This is shown once. Copy it now into the application's OIDC configuration."
      />
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="size-4" /> {revealed.clientId}</CardTitle>
          <CardDescription>The link is invalid after this page reloads.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs text-slate-100"><code>{revealed.secret}</code></pre>
          <p className="text-xs text-[var(--muted-foreground)]">
            Store it in the application's secret manager. Do not paste it into chat, tickets or source control.
          </p>
          <Link href="/manage/apps" className={buttonClass("outline", "sm")}>Back to applications</Link>
        </CardContent>
      </Card>
    </>
  );
}
