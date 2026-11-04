"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ClipboardList, CircleHelp, LayoutDashboard, FolderKanban, LogOut, ShieldCheck, FlaskConical } from "lucide-react";
import { SECTION_KEYS, SECTION_LABEL, type SectionKey } from "@d4d/shared";
import { Logo } from "@/components/logo";
import { cn, initials } from "@/lib/utils";
import { api } from "@/lib/api";
import type { Session } from "@/lib/session";

const kundeNav = [
  { href: "/uebersicht", label: "Übersicht", icon: LayoutDashboard },
  { href: "/meine-daten", label: "Meine Daten", icon: ClipboardList },
  { href: "/fragen-antworten", label: "Fragen & Antworten", icon: CircleHelp },
];
const adminNav = [
  { href: "/admin", label: "Projekte", icon: FolderKanban },
  { href: "/admin/2fa", label: "Sicherheit (2FA)", icon: ShieldCheck },
];

/** Section links under "Meine Daten", highlighting whichever section is in view. */
function DatenSubNav() {
  const [active, setActive] = useState<SectionKey>("basisdaten");
  useEffect(() => {
    let io: IntersectionObserver | undefined;
    // sections mount after the async load, so wait for them
    const t = setInterval(() => {
      const els = SECTION_KEYS.map((k) => document.getElementById(`section-${k}`)).filter((e): e is HTMLElement => !!e);
      if (els.length < SECTION_KEYS.length) return;
      clearInterval(t);
      io = new IntersectionObserver(
        (entries) => {
          const v = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
          if (v) setActive(v.target.id.replace("section-", "") as SectionKey);
        },
        { rootMargin: "-10% 0px -70% 0px" },
      );
      els.forEach((el) => io!.observe(el));
    }, 300);
    return () => {
      clearInterval(t);
      io?.disconnect();
    };
  }, []);

  return (
    <ul className="ml-[21px] mt-0.5 flex flex-col gap-0.5 border-l border-black/10 pl-3">
      {SECTION_KEYS.map((k) => (
        <li key={k}>
          <a
            href={`/meine-daten#section-${k}`}
            onClick={(e) => {
              const el = document.getElementById(`section-${k}`);
              if (el) {
                e.preventDefault();
                el.scrollIntoView({ behavior: "smooth" });
                history.replaceState(null, "", `#section-${k}`);
                setActive(k);
              }
            }}
            aria-current={active === k ? "location" : undefined}
            className={cn(
              "block rounded-md px-3 py-1.5 text-[13px] font-medium leading-[18px] transition-colors",
              active === k ? "bg-black/5 text-ink" : "text-ink-soft hover:bg-black/5 hover:text-ink",
            )}
          >
            {SECTION_LABEL[k]}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function AppShell({ session, children }: { session: Session; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const nav = session.role === "admin" ? (session.mfa ? adminNav : adminNav.slice(1)) : kundeNav;

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" || pathname.startsWith("/admin/projekte") : pathname.startsWith(href));

  async function logout() {
    await api.session.logout();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div data-portal className="mx-auto flex min-h-dvh w-full max-w-[1600px] gap-5 p-3 sm:p-4 lg:h-dvh lg:p-5">
      {/* Sidebar (desktop) */}
      <aside className="glass-sidebar hidden w-72 shrink-0 flex-col rounded-xl p-4 lg:flex">
        <div className="px-3 pb-4 pt-3">
          <Logo />
          <div className="mt-5 h-px bg-gradient-to-r from-brand-secondary via-brand to-transparent opacity-70" aria-hidden />
        </div>
        <p className="px-3 pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-soft">
          {session.role === "admin" ? "Verwaltung" : "Ihr Projekt"}
        </p>
        <nav aria-label="Hauptnavigation" className="flex flex-col gap-0.5">
          {nav.map(({ href, label, icon: Icon }) => (
            <div key={href}>
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cn(
                "relative flex items-center gap-3 rounded-md px-3 py-2.5 text-[14px] font-medium leading-5 transition-colors",
                isActive(href) ? "glass-sidebar-item text-ink" : "text-ink-soft hover:bg-black/5 hover:text-ink",
              )}
            >
              {isActive(href) && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-brand" aria-hidden />}
              <Icon className={cn("size-[18px]", isActive(href) && "text-brand")} strokeWidth={1.75} aria-hidden />
              {label}
            </Link>
            {href === "/meine-daten" && pathname.startsWith("/meine-daten") && <DatenSubNav />}
            </div>
          ))}
        </nav>

        <div className="mt-auto space-y-3">
          <div className="flex items-start gap-2 glass-sidebar-note rounded-md px-3 py-2.5 text-[12px] leading-[18px] text-ink">
            <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold">Demo-Modus.</strong> Daten bleiben nur in diesem Browser.
            </span>
          </div>
          <div className="glass-sidebar-item flex items-center gap-3 rounded-lg p-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-secondary to-brand text-[13px] font-semibold text-ink" aria-hidden>
              {initials(session.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium leading-5">{session.name}</p>
              <p className="truncate text-[12px] leading-[18px] text-ink-soft">{session.email}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-[14px] font-medium leading-5 text-ink-soft transition-colors hover:bg-black/5 hover:text-ink"
          >
            <LogOut className="size-[18px]" strokeWidth={1.75} aria-hidden /> Abmelden
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-3 lg:min-h-0 lg:gap-0">
        {/* Top bar (mobile / tablet) */}
        <header className="glass-strong flex items-center gap-3 rounded-lg px-4 py-3 lg:hidden">
          <Logo suffix={null} className="text-[18px]" />
          <nav aria-label="Hauptnavigation" className="ml-auto flex items-center gap-1">
            {nav.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                aria-label={label}
                className={cn("flex items-center gap-2 rounded-[999px] px-3 py-2 text-[14px] font-medium", isActive(href) ? "bg-brand-light" : "text-ink-soft hover:bg-black/5")}
              >
                <Icon className="size-4" aria-hidden />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            ))}
            <button onClick={logout} aria-label="Abmelden" className="rounded-full p-2 text-ink-soft hover:bg-white/60">
              <LogOut className="size-4" aria-hidden />
            </button>
          </nav>
        </header>

        <main className="glass-panel min-w-0 flex-1 rounded-xl lg:overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
