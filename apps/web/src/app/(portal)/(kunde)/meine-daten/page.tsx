import type { Metadata } from "next";
import { MeineDatenView } from "./view";

export const metadata: Metadata = { title: "Meine Daten" };

export default function MeineDatenPage() {
  return <MeineDatenView />;
}
