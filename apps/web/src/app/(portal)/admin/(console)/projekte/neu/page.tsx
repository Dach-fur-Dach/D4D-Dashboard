import type { Metadata } from "next";
import { NeuesProjektForm } from "./neues-projekt-form";

export const metadata: Metadata = { title: "Neues Projekt" };

export default function NeuesProjektPage() {
  return <NeuesProjektForm />;
}
