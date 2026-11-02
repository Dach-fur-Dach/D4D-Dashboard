import type { Metadata } from "next";
import { UebersichtView } from "./view";

export const metadata: Metadata = { title: "Übersicht" };

export default function UebersichtPage() {
  return <UebersichtView />;
}
