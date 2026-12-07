import type { Metadata } from "next";
import { VermieterAbrechnung } from "./vermieter-abrechnung";

export const metadata: Metadata = { title: "Abrechnung" };

export default async function VermieterAbrechnungPage({
  params,
  searchParams,
}: {
  params: Promise<{ kundeId: string }>;
  searchParams: Promise<{ jahr?: string }>;
}) {
  const [{ kundeId }, { jahr }] = await Promise.all([params, searchParams]);
  const gewaehlt = Number(jahr);
  return <VermieterAbrechnung kundeId={kundeId} jahr={Number.isInteger(gewaehlt) ? gewaehlt : new Date().getFullYear()} />;
}
