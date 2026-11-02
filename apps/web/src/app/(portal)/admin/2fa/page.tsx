import type { Metadata } from "next";
import { requireSession } from "@/lib/session.server";
import { TwoFactorView } from "./view";

export const metadata: Metadata = { title: "Sicherheit (2FA)" };

export default async function TwoFactorPage() {
  const s = await requireSession("admin");
  return <TwoFactorView mfa={s.mfa} />;
}
