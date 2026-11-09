import type { Metadata } from "next";
import { UebersichtView } from "./view";

export const metadata: Metadata = { title: "Dashboard" };

export default function UebersichtPage() {
  return <UebersichtView />;
}
