import { Suspense } from "react";
import type { Metadata } from "next";
import { PasswortSetzenView } from "./passwort-setzen-view";

export const metadata: Metadata = { title: "Passwort festlegen" };

export default function PasswortSetzenPage() {
  return (
    <Suspense>
      <PasswortSetzenView />
    </Suspense>
  );
}
