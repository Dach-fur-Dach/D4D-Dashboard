import type { Metadata } from "next";
import { ReststromView } from "@/components/portal/views";

export const metadata: Metadata = { title: "Reststrom" };

export default function Page() {
  return <ReststromView />;
}
