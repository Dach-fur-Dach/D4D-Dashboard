import type { Metadata } from "next";
import { PasswortVergessenView } from "./passwort-vergessen-view";

export const metadata: Metadata = { title: "Passwort vergessen" };

export default function PasswortVergessenPage() {
  return <PasswortVergessenView />;
}
