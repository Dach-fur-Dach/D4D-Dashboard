"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, Building2, ClipboardList, CircleHelp, DoorOpen, FileText, FolderKanban, History, House, LogOut, Lock, Send, ShieldCheck, FlaskConical, UserRound, Zap } from "lucide-react";
import { SECTION_KEYS, SECTION_LABEL } from "@d4d/shared";
import { Logo } from "@/components/logo";
import { cn, initials } from "@/lib/utils";
import { sectionHref } from "@/lib/sections";
import { api } from "@/lib/api";
import { ActiveProjektProvider, useActiveProjekt } from "@/components/active-projekt";
import { ProjektSwitcher } from "@/components/projekt-switcher";
import type { Session } from "@/lib/session";

interface NavItem {
  href: string;
  label: string;
  icon: typeof House;
  /** Opens once the landlord has portal access (Vertragsstatus Kundenportal). */
  gated?: boolean;
}

const MOCK_MODE = process.env.NEXT_PUBLIC_API_MODE !== "http";

const kundeNav: NavItem[] = [
  { href: "/uebersicht", label: "Dashboard", icon: House },
  { href: "/immobilien", label: "Immobilien", icon: Building2, gated: true },
  { href: "/wohneinheiten", label: "Wohneinheiten", icon: DoorOpen, gated: true },
  { href: "/abrechnung", label: "Abrechnung", icon: FileText, gated: true },
  { href: "/zaehler", label: "Zähler", icon: Activity, gated: true },
  { href: "/reststrom", label: "Reststrom", icon: Zap, gated: true },
  { href: "/meine-daten", label: "Meine Daten", icon: ClipboardList },
  { href: "/fragen-antworten", label: "Fragen & Antworten", icon: CircleHelp },
  { href: "/konto", label: "Konto", icon: UserRound },
];
const adminNav: NavItem[] = [
  { href: "/admin", label: "Projekte", icon: FolderKanban },
  { href: "/admin/protokoll", label: "Protokoll", icon: History },
  { href: "/admin/einladungen", label: "Einladungen", icon: Send },
  { href: "/admin/2fa", label: "Sicherheit (2FA)", icon: ShieldCheck },
  { href: "/konto", label: "Konto", icon: UserRound },
];

/** Section links under "Meine Daten": one page per section. */
function DatenSubNav() {
  const pathname = usePathname();
  return (
    <ul className="ml-[21px] mt-0.5 flex flex-col gap-0.5 border-l border-black/10 pl-3">
      {SECTION_KEYS.map((k) => (
        <li key={k}>
          <Link
            href={sectionHref(k)}
            aria-current={pathname === sectionHref(k) ? "page" : undefined}
            className={cn(
              "block rounded-md px-3 py-1.5 text-[13px] font-medium leading-[18px] transition-colors",
              pathname === sectionHref(k) ? "bg-black/5 text-ink" : "text-ink-soft hover:bg-black/5 hover:text-ink",
            )}
          >
            {SECTION_LABEL[k]}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AppShell({ session, children }: { session: Session; children: React.ReactNode }) {
  return (
    <ActiveProjektProvider enabled={session.role === "kunde"}>
      <ShellFrame session={session}>{children}</ShellFrame>
    </ActiveProjektProvider>
  );
}

function ShellFrame({ session, children }: { session: Session; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const active = useActiveProjekt().active;
  const progress = active?.progress;
  const isLocked = (item: NavItem) => !!item.gated && !!active && !active.portalFreigeschaltet;
  const nav = session.role === "admin" ? (session.mfa ? adminNav : adminNav.filter((n) => n.href === "/admin/2fa")) : kundeNav;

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
        {session.role === "kunde" && <ProjektSwitcher className="pb-4" />}
        <p className="px-3 pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-soft">
          {session.role === "admin" ? "Verwaltung" : "Ihr Projekt"}
        </p>
        <nav aria-label="Hauptnavigation" className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
          {nav.map((item) => {
            const { href, label, icon: Icon } = item;
            return isLocked(item) ? (
              <div
                key={href}
                aria-disabled="true"
                title="Verfügbar ab Schritt 5: Zugang zum Kundenportal"
                className="flex cursor-not-allowed items-center gap-3 rounded-md px-3 py-2.5 text-[14px] font-medium leading-5 text-ink-soft/45"
              >
                <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                {label}
                <Lock className="ml-auto size-3.5" aria-hidden />
              </div>
            ) : (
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
              {href === "/meine-daten" && progress && (
                <span
                  aria-label={`${progress.complete} von ${progress.required} Bereichen vollständig`}
                  className="ml-auto text-[12px] font-medium tabular-nums text-ink-soft"
                >
                  {Math.round((progress.complete / progress.required) * 100)} %
                </span>
              )}
            </Link>
            {href === "/meine-daten" && pathname.startsWith("/meine-daten") && <DatenSubNav />}
            </div>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          {MOCK_MODE && (
            <div className="flex items-start gap-2 glass-sidebar-note rounded-md px-3 py-2.5 text-[12px] leading-[18px] text-ink">
              <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <strong className="font-semibold">Demo-Modus.</strong> Daten bleiben nur in diesem Browser.
              </span>
            </div>
          )}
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
          <nav aria-label="Hauptnavigation" className="ml-auto flex min-w-0 items-center gap-1 overflow-x-auto">
            {nav.filter((item) => !isLocked(item)).map(({ href, label, icon: Icon }) => (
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

        {session.role === "kunde" && <ProjektSwitcher className="glass-strong rounded-lg p-3 lg:hidden" />}

        <main className="glass-panel min-w-0 flex-1 rounded-xl lg:overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
      {session.role === "kunde" && pathname !== "/fragen-antworten" && (
        <Link
          href="/fragen-antworten"
          aria-label="Fragen & Antworten"
          title="Fragen & Antworten"
          className="fixed bottom-6 right-6 z-30 flex size-14 items-center justify-center rounded-full bg-brand text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_24px_rgba(61,184,235,0.45)] transition-[filter] hover:brightness-95 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <CircleHelp className="size-6" aria-hidden />
        </Link>
      )}
    </div>
  );
}
