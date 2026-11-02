import type { Metadata } from "next";
import { ProjektListe } from "./projekt-liste";

export const metadata: Metadata = { title: "Projekte" };

export default function AdminHome() {
  return <ProjektListe />;
}
