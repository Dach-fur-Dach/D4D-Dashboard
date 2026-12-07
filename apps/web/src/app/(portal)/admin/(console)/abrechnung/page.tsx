import type { Metadata } from "next";
import { AbrechnungUebersicht } from "./abrechnung-uebersicht";

export const metadata: Metadata = { title: "Abrechnung" };

export default async function AbrechnungPage({ searchParams }: { searchParams: Promise<{ jahr?: string }> }) {
  const { jahr } = await searchParams;
  const gewaehlt = Number(jahr);
  const aktuell = new Date().getFullYear();
  return <AbrechnungUebersicht jahr={Number.isInteger(gewaehlt) && gewaehlt >= 2000 && gewaehlt <= 2100 ? gewaehlt : aktuell} />;
}
