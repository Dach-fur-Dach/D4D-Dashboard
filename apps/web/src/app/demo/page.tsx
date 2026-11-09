import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoView } from "./demo-view";

export const metadata: Metadata = { title: "Demo" };

export default function DemoPage() {
  if (process.env.NEXT_PUBLIC_API_MODE === "http") notFound();
  return <DemoView />;
}
