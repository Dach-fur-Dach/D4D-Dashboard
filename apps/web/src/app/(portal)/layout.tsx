import { AppShell } from "@/components/shell";
import { requireSession } from "@/lib/session.server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  return <AppShell session={session}>{children}</AppShell>;
}
