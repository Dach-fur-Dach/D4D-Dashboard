import type { Metadata } from "next";
import { WohneinheitenView } from "@/components/portal/views";

export const metadata: Metadata = { title: "Wohneinheiten" };

export default function Page() {
  return <WohneinheitenView />;
}
