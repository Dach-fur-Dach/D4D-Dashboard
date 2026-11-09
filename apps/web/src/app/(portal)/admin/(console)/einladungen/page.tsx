import { Suspense } from "react";
import type { Metadata } from "next";
import { EinladungenView } from "./einladungen-view";

export const metadata: Metadata = { title: "Einladungen" };

export default function EinladungenPage() {
  return (
    <Suspense>
      <EinladungenView />
    </Suspense>
  );
}
