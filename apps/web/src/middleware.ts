import { NextResponse, type NextRequest } from "next/server";
import { homeFor, parseSession, SESSION_COOKIE } from "@/lib/session";

export function middleware(req: NextRequest) {
  const s = parseSession(req.cookies.get(SESSION_COOKIE)?.value);
  const { pathname } = req.nextUrl;
  const go = (p: string) => NextResponse.redirect(new URL(p, req.url));

  if (pathname === "/") return go(s ? homeFor(s) : "/login");

  if (pathname === "/login") {
    // An admin who has not passed 2FA stays on the login flow.
    if (s && (s.role === "kunde" || s.mfa)) return go(homeFor(s));
    return NextResponse.next();
  }

  if (!s) return go(`/login?next=${encodeURIComponent(pathname)}`);

  if (pathname.startsWith("/admin")) {
    if (s.role !== "admin") return go("/uebersicht");
    if (!s.mfa && pathname !== "/admin/2fa") return go("/admin/2fa");
    return NextResponse.next();
  }

  if (s.role === "admin") return go(homeFor(s));
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/uebersicht/:path*", "/meine-daten/:path*", "/fragen-antworten/:path*", "/admin/:path*"],
};
