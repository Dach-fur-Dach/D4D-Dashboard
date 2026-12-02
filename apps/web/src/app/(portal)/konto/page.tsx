import type { Metadata } from "next";
import { requireSession } from "@/lib/session.server";
import { KontoView } from "./konto-view";

export const metadata: Metadata = { title: "Konto" };

export default async function KontoPage() {
  const s = await requireSession();
  return <KontoView email={s.email} />;
}
