import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SECTION_LABEL } from "@d4d/shared";
import { sectionFromSlug } from "@/lib/sections";
import { SectionView } from "./view";

type Params = Promise<{ section: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const key = sectionFromSlug((await params).section);
  return { title: key ? SECTION_LABEL[key] : "Meine Daten" };
}

export default async function SectionPage({ params }: { params: Params }) {
  const key = sectionFromSlug((await params).section);
  if (!key) notFound();
  return <SectionView sectionKey={key} />;
}
