import { redirect } from "next/navigation";
import { sectionHref } from "@/lib/sections";

export default function MeineDatenPage() {
  redirect(sectionHref("basisdaten"));
}
