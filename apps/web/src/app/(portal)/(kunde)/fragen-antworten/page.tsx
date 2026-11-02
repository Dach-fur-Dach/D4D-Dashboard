import type { Metadata } from "next";
import { FragenView } from "./view";

export const metadata: Metadata = { title: "Fragen & Antworten" };

export default function FragenAntwortenPage() {
  return <FragenView />;
}
