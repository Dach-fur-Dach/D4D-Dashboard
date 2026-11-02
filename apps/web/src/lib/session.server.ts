import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { parseSession, SESSION_COOKIE, type Session } from "./session";

export async function getServerSession(): Promise<Session | null> {
  const store = await cookies();
  return parseSession(store.get(SESSION_COOKIE)?.value);
}

/** Server-side role gate: never rely on a client redirect. */
export async function requireSession(role?: Session["role"]): Promise<Session> {
  const s = await getServerSession();
  if (!s) redirect("/login");
  if (role && s.role !== role) redirect(s.role === "admin" ? "/admin" : "/uebersicht");
  return s;
}
