import type { Metadata } from "next";
import { ImmobilienView } from "@/components/portal/views";

export const metadata: Metadata = { title: "Immobilien" };

export default function Page() {
  return <ImmobilienView />;
}
