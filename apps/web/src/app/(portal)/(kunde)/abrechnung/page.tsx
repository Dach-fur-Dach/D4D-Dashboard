import type { Metadata } from "next";
import { AbrechnungView } from "@/components/portal/views";

export const metadata: Metadata = { title: "Abrechnung" };

export default function Page() {
  return <AbrechnungView />;
}
