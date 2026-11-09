import type { Metadata } from "next";
import { ZaehlerView } from "@/components/portal/views";

export const metadata: Metadata = { title: "Zähler" };

export default function Page() {
  return <ZaehlerView />;
}
