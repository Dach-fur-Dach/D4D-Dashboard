import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session.server";

/** Admin console: a password alone is not enough, 2FA must be satisfied for this session. */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession("admin");
  if (!s.mfa) redirect("/admin/2fa");
  return children;
}
