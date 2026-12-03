import { redirect } from "next/navigation";
import { stepFromNumber, stepHref } from "@/lib/sections";

type SearchParams = Promise<{ schritt?: string | string[] }>;

/** "/meine-daten?schritt=3" opens step 3; without a valid number the first step. */
export default async function MeineDatenPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).schritt;
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  redirect(stepHref(stepFromNumber(n) ?? "basisdaten"));
}
