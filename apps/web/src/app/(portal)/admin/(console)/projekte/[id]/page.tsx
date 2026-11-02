import type { Metadata } from "next";
import { ProjektDetail } from "./projekt-detail";

export const metadata: Metadata = { title: "Projekt" };

export default async function ProjektPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjektDetail id={id} />;
}
