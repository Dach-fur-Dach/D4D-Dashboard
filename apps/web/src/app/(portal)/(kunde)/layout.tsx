import { requireSession } from "@/lib/session.server";

export default async function KundeLayout({ children }: { children: React.ReactNode }) {
  await requireSession("kunde");
  return children;
}
