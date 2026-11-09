import { Suspense } from "react";
import type { Metadata } from "next";
import { RegistrierenView } from "./registrieren-view";

export const metadata: Metadata = { title: "Registrieren" };

export default function RegistrierenPage() {
  return (
    <Suspense>
      <RegistrierenView />
    </Suspense>
  );
}
