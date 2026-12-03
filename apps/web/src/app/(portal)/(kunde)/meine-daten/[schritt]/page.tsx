import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ONBOARDING_STEPS } from "@d4d/shared";
import { stepFromLegacySlug, stepFromSlug, stepHref } from "@/lib/sections";

type Params = Promise<{ schritt: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const key = stepFromSlug((await params).schritt);
  const label = ONBOARDING_STEPS.find((s) => s.key === key)?.label;
  return { title: label ? `Onboarding: ${label}` : "Onboarding" };
}

/** The step itself is rendered by the layout (OnboardingLayoutView), so its data survives step changes; this page only checks the slug. */
export default async function SchrittPage({ params }: { params: Params }) {
  const slug = (await params).schritt;
  if (stepFromSlug(slug)) return null;
  const legacy = stepFromLegacySlug(slug);
  if (legacy) redirect(stepHref(legacy));
  notFound();
}
