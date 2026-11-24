"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CircleHelp,
  DoorOpen,
  FileText,
  FlaskConical,
  FolderKanban,
  Gauge,
  House,
  Lock,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  ShieldCheck,
  UserRound,
  UtilityPole,
} from "lucide-react";
import { isPortalUnlocked } from "@d4d/shared";
import { Logo } from "@/components/logo";
import { cn, initials } from "@/lib/utils";
import { api } from "@/lib/api";
import { ActiveProjektProvider, useActiveProjekt } from "@/components/active-projekt";
import { ProjektSwitcher } from "@/components/projekt-switcher";
import type { Session } from "@/lib/session";

interface NavItem {
  href: string;
  label: string;
  /** Shown under the icon when the sidebar is collapsed. */
  short: string;
  icon: typeof House;
  /** Opens once the landlord has portal access (Vertragsstatus Kundenportal). */
  gated?: boolean;
}

const kundeNav: NavItem[] = [
  { href: "/uebersicht", label: "Dashboard", short: "Start", icon: House },
  { href: "/immobilien", label: "Immobilien", short: "Objekte", icon: Building2, gated: true },
  { href: "/wohneinheiten", label: "Wohneinheiten", short: "Wohnungen", icon: DoorOpen, gated: true },
  { href: "/zaehler", label: "Zähler", short: "Zähler", icon: Gauge, gated: true },
  { href: "/abrechnung", label: "Abrechnung", short: "Abrechnung", icon: FileText, gated: true },
  { href: "/reststrom", label: "Reststrom", short: "Reststrom", icon: UtilityPole, gated: true },
  { href: "/meine-daten", label: "Meine Daten", short: "Daten", icon: UserRound },
  { href: "/fragen-antworten", label: "Fragen & Antworten", short: "Hilfe", icon: CircleHelp },
];
const adminNav: NavItem[] = [
  { href: "/admin", label: "Projekte", short: "Projekte", icon: FolderKanban },
  { href: "/admin/einladungen", label: "Einladungen", short: "Einladen", icon: Send },
  { href: "/admin/2fa", label: "Sicherheit (2FA)", short: "2FA", icon: ShieldCheck },
];

const COLLAPSED_KEY = "d4d:sidebar-collapsed";

/** Remembers the sidebar state per browser; storage may be blocked, so every access is guarded. */
function useCollapsed() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      /* storage unavailable: keep the default */
    }
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, c ? "0" : "1");
      } catch {
        /* storage unavailable: the state still applies for this page view */
      }
      return !c;
    });
  return { collapsed, toggle };
}

export function AppShell({ session, children }: { session: Session; children: React.ReactNode }) {
  return (
    <ActiveProjektProvider enabled={session.role === "kunde"}>
      <ShellFrame session={session}>{children}</ShellFrame>
    </ActiveProjektProvider>
  );
}

function NavEntry({ item, active, locked, collapsed, badge }: { item: NavItem; active: boolean; locked: boolean; collapsed: boolean; badge?: string }) {
  const { href, label, short, icon: Icon } = item;
  const layout = collapsed
    ? "flex-col items-center justify-center gap-1 px-1 py-2.5 text-[12px] leading-4 text-center"
    : "items-center gap-3.5 px-3 py-3 text-[15px] leading-5";
  const iconEl = <Icon className={cn("size-6 shrink-0", active && "text-brand")} strokeWidth={1.75} aria-hidden />;

  if (locked) {
    return (
      <div
        aria-disabled="true"
        title={`${label}: verfügbar ab Schritt 5, Zugang zum Kundenportal`}
        className={cn("flex min-h-12 cursor-not-allowed items-center rounded-md font-medium text-ink-soft/45", layout)}
      >
        {iconEl}
        {collapsed ? <span className="sr-only">{label}, noch gesperrt</span> : label}
        {!collapsed && <Lock className="ml-auto size-4" aria-hidden />}
      </div>
    );
  }
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        "relative flex min-h-12 rounded-md font-medium transition-colors",
        layout,
        active ? "glass-sidebar-item text-ink" : "text-ink-soft hover:bg-black/5 hover:text-ink",
      )}
    >
      {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-brand" aria-hidden />}
      {iconEl}
      <span aria-hidden={collapsed || undefined}>{collapsed ? short : label}</span>
      {!collapsed && badge && <span className="ml-auto text-[13px] font-medium tabular-nums text-ink-soft">{badge}</span>}
    </Link>
  );
}

function ShellFrame({ session, children }: { session: Session; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const active = useActiveProjekt().active;
  const progress = active?.progress;
  const { collapsed, toggle } = useCollapsed();
  const isLocked = (item: NavItem) => !!item.gated && !!active && !isPortalUnlocked(active.vertragsstatus);
  const nav = session.role === "admin" ? (session.mfa ? adminNav : adminNav.filter((n) => n.href === "/admin/2fa")) : kundeNav;

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" || pathname.startsWith("/admin/projekte") : pathname.startsWith(href));
  const datenBadge = progress && progress.complete < progress.required ? `${progress.complete}/${progress.required}` : undefined;

  async function logout() {
    await api.session.logout();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div data-portal className="mx-auto flex min-h-dvh w-full max-w-[1600px] gap-5 p-3 sm:p-4 lg:h-dvh lg:p-5">
      {/* Sidebar (desktop) */}
      <aside
        className={cn(
          "glass-sidebar hidden shrink-0 flex-col rounded-xl p-3 transition-[width] duration-200 lg:flex",
          collapsed ? "w-[104px]" : "w-72",
        )}
      >
        <div className={cn("flex items-center gap-2 pb-3 pt-2", collapsed ? "flex-col px-0" : "px-3")}>
          {collapsed ? <span className="text-[18px] font-bold tracking-tight">DfD</span> : <Logo suffix={null} className="whitespace-nowrap" />}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Menü ausklappen" : "Menü einklappen"}
            title={collapsed ? "Menü ausklappen" : "Menü einklappen"}
            className={cn("flex size-11 items-center justify-center rounded-md text-ink-soft hover:bg-black/5 hover:text-ink", !collapsed && "ml-auto")}
          >
            {collapsed ? <PanelLeftOpen className="size-6" strokeWidth={1.75} aria-hidden /> : <PanelLeftClose className="size-6" strokeWidth={1.75} aria-hidden />}
          </button>
        </div>
        <div className="mx-3 mb-4 h-px bg-gradient-to-r from-brand-secondary via-brand to-transparent opacity-70" aria-hidden />
        {session.role === "kunde" && !collapsed && <ProjektSwitcher className="pb-4" />}
        <nav aria-label="Hauptnavigation" className="flex min-h-0 flex-col gap-1 overflow-y-auto">
          {nav.map((item) => (
            <NavEntry
              key={item.href}
              item={item}
              active={isActive(item.href)}
              locked={isLocked(item)}
              collapsed={collapsed}
              badge={item.href === "/meine-daten" ? datenBadge : undefined}
            />
          ))}
        </nav>

        <div className="mt-auto space-y-3 pt-3">
          {!collapsed && (
            <div className="glass-sidebar-note flex items-start gap-2 rounded-md px-3 py-2.5 text-[12px] leading-[18px] text-ink">
              <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <strong className="font-semibold">Demo-Modus.</strong> Daten bleiben nur in diesem Browser.
              </span>
            </div>
          )}
          <div className={cn("glass-sidebar-item flex items-center gap-3 rounded-lg p-2.5", collapsed && "justify-center")} title={collapsed ? `${session.name}, ${session.email}` : undefined}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-secondary to-brand text-[14px] font-semibold text-ink" aria-hidden>
              {initials(session.name)}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium leading-5">{session.name}</p>
                <p className="truncate text-[12px] leading-[18px] text-ink-soft">{session.email}</p>
              </div>
            )}
          </div>
          <button
            onClick={logout}
            className={cn(
              "flex min-h-12 w-full rounded-md font-medium text-ink-soft transition-colors hover:bg-black/5 hover:text-ink",
              collapsed ? "flex-col items-center justify-center gap-1 px-1 py-2 text-[12px] leading-4" : "items-center gap-3.5 px-3 py-2.5 text-[15px] leading-5",
            )}
          >
            <LogOut className="size-6" strokeWidth={1.75} aria-hidden /> Abmelden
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
                className={cn("flex min-h-11 items-center gap-2 rounded-[999px] px-3 py-2 text-[14px] font-medium", isActive(href) ? "bg-brand-light" : "text-ink-soft hover:bg-black/5")}
              >
                <Icon className="size-5" aria-hidden />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            ))}
            <button onClick={logout} aria-label="Abmelden" className="flex size-11 items-center justify-center rounded-full text-ink-soft hover:bg-white/60">
              <LogOut className="size-5" aria-hidden />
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
