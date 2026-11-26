import type { Metadata } from "next";
import { ProtokollView } from "./protokoll-view";

export const metadata: Metadata = { title: "Protokoll" };

export default function ProtokollPage() {
  return <ProtokollView />;
}
