"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { ChevronDown, KeyRound, LogOut, Menu as MenuIcon, Search, Stamp, X } from "lucide-react";
import { usePermissions } from "@/components/permissions";
import { AppTile } from "@/components/shell/app-tile";
import { CommandPalette } from "@/components/shell/command-palette";
import { LeaveGuard } from "@/components/shell/leave-guard";
import { usePendingApprovals } from "@/components/shell/pending-approvals";
import { Button } from "@/components/ui/button";
import { DialogHost } from "@/components/ui/dialog-host";
import { Menu, MenuContent, MenuItem, MenuLine, MenuLink, MenuTrigger } from "@/components/ui/menu";
import { EmptyState } from "@/components/ui/state";
import { ToastRegion } from "@/components/ui/toast-region";
import { activeApp, activeLink, isGroup, visibleApps, type AppEntry, type AppKey } from "@/lib/navigation";
import { pageAllowed } from "@/lib/rbac-shared";
import { explainFields } from "@/lib/validity";

const LAST_APP = "erp:app";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useEffect(explainFields, []);
  if (pathname.startsWith("/auth") || pathname === "/health") return <>{children}<ToastRegion /></>;
  return <Shell pathname={pathname}>{children}</Shell>;
}

function Shell({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const { me, loaded } = usePermissions();
  const router = useRouter();
  const [previous, setPrevious] = useState<AppKey | null>(null);
  const [searching, setSearching] = useState(false);
  const launcher = useRef<HTMLDialogElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const waiting = usePendingApprovals(pathname);

  const apps = useMemo(() => visibleApps(me?.perms ?? null), [me]);
  const app = activeApp(apps, pathname, previous);
  const blocked = loaded && !!me && !pageAllowed(pathname, me.perms);

  useEffect(() => {
    setPrevious(sessionStorage.getItem(LAST_APP) as AppKey | null);
  }, []);

  const appKey = app?.key;
  useEffect(() => {
    if (!appKey) return;
    setPrevious(appKey);
    sessionStorage.setItem(LAST_APP, appKey);
  }, [appKey]);

  useEffect(() => {
    if (blocked && pathname === "/dashboard") router.replace("/");
  }, [blocked, pathname, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = useCallback((key: AppKey) => {
    setPrevious(key);
    sessionStorage.setItem(LAST_APP, key);
    launcher.current?.close();
    drawer.current?.close();
  }, []);

  const name = me?.name || me?.email || "Account";

  return (
    <div className="app">
      <a href="#main-content" className="skip">Skip navigation</a>
      <header className="nav">
        <button type="button" className="nav-btn max-lg:hidden" aria-label="Open apps" aria-haspopup="dialog" onClick={() => launcher.current?.showModal()}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
            {[1, 7, 13].flatMap((y) => [1, 7, 13].map((x) => <rect key={`${x}${y}`} x={x} y={y} width="4" height="4" rx="1" />))}
          </svg>
        </button>
        <button type="button" className="nav-btn lg:hidden" aria-label="Open menu" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
          <MenuIcon size={20} aria-hidden="true" />
        </button>
        {app ? (
          <Link href={app.href} className="nav-app"><AppTile app={app} size={26} />{app.label}</Link>
        ) : (
          <Link href="/" className="nav-app"><Image src="/logo-mark.svg" alt="" width={58} height={14} priority />ERP</Link>
        )}
        {app && app.menu.length > 1 && <AppMenu app={app} pathname={pathname} />}
        <div className="nav-end">
          <button type="button" className="nav-search" aria-label="Search menus or documents" onClick={() => setSearching(true)}>
            <Search size={16} aria-hidden="true" /><span>Search documents</span><kbd className="kbd">Ctrl K</kbd>
          </button>
          <Link href="/approvals" className="nav-btn" aria-label={waiting ? `Approvals, ${waiting} waiting for your decision` : "Approvals"} title="Approvals">
            <Stamp size={18} aria-hidden="true" />{waiting > 0 && <span className="nav-count">{waiting}</span>}
          </Link>
          <Menu modal={false}>
            <MenuTrigger className="nav-btn" aria-label={`Account ${name}`}>
              <span className="avatar avatar-round">{name.slice(0, 1).toUpperCase()}</span>
              <span className="max-w-36 truncate max-2xl:hidden">{name}</span>
            </MenuTrigger>
            <MenuContent align="end">
              <div className="px-2.5 pb-1.5 pt-1.5">
                <p className="truncate font-semibold">{name}</p>
                <p className="truncate text-[13px] text-ink-2">{me?.email}</p>
                {me && <p className="text-[13px] text-ink-2">Roles: {me.roles.join(", ")}</p>}
              </div>
              <MenuLine />
              <MenuLink href="/settings/account"><KeyRound aria-hidden="true" />My account</MenuLink>
              <MenuItem onSelect={() => signOut({ callbackUrl: "/auth/login" })}><LogOut aria-hidden="true" />Sign out</MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </header>

      <main id="main-content" className="app-main" tabIndex={-1}>
        {blocked ? (
          <EmptyState title="Your role has no access to this page" text={`Current role: ${me?.roles.join(", ")}. Contact an admin if you need this page for your work.`}>
            <Button asChild variant="outline"><Link href="/">Back to home</Link></Button>
          </EmptyState>
        ) : children}
      </main>

      <dialog ref={launcher} className="launcher" aria-label="Apps" onClick={(e) => { if (e.target === e.currentTarget) launcher.current?.close(); }}>
        <div className="launcher-in">
          <nav className="apps" aria-label="Apps">
            {apps.map((a) => <AppLink key={a.key} app={a} current={a.key === app?.key} onPick={pick} />)}
          </nav>
          <Link href="/" className="btn btn-ghost mt-2 w-full" onClick={() => launcher.current?.close()}>Open home</Link>
        </div>
      </dialog>

      <dialog ref={drawer} className="drawer" aria-label="Menu" onClick={(e) => { if (e.target === e.currentTarget) drawer.current?.close(); }}>
        <div className="drawer-head">
          <Link href="/" className="flex min-h-11 items-center" onClick={() => drawer.current?.close()} aria-label="Home"><Image src="/logo-mark.svg" alt="" width={74} height={18} /></Link>
          <button type="button" className="nav-btn" aria-label="Close menu" onClick={() => drawer.current?.close()}><X size={20} aria-hidden="true" /></button>
        </div>
        {app && app.menu.length > 1 && (
          <nav className="drawer-group" aria-label={`Menu ${app.label}`}>
            {app.menu.map((entry) => isGroup(entry) ? (
              <div key={entry.label}>
                <p className="menu-label">{entry.label}</p>
                {entry.items.map((item) => <DrawerLink key={item.href} href={item.href} label={item.label} current={activeLink(app, pathname)?.href === item.href} onClick={() => drawer.current?.close()} />)}
              </div>
            ) : <DrawerLink key={entry.href} href={entry.href} label={entry.label} current={activeLink(app, pathname)?.href === entry.href} onClick={() => drawer.current?.close()} />)}
          </nav>
        )}
        <nav className="drawer-group border-b-0" aria-label="Apps">
          <p className="menu-label">Application</p>
          {apps.map((a) => (
            <Link key={a.key} href={a.href} className="drawer-link" aria-current={a.key === app?.key ? "page" : undefined} onClick={() => pick(a.key)}>
              <AppTile app={a} size={32} />{a.label}
            </Link>
          ))}
        </nav>
      </dialog>

      <CommandPalette open={searching} onClose={() => setSearching(false)} apps={apps} current={app} perms={me?.perms ?? null} />
      <LeaveGuard />
      <DialogHost />
      <ToastRegion />
    </div>
  );
}

export function AppLink({ app, current, size = 52, onPick }: { app: AppEntry; current?: boolean; size?: number; onPick?: (key: AppKey) => void }) {
  return (
    <Link href={app.href} className="app-link" aria-current={current ? "page" : undefined} onClick={() => onPick?.(app.key)}>
      <AppTile app={app} size={size} />{app.label}
    </Link>
  );
}

function DrawerLink({ href, label, current, onClick }: { href: string; label: string; current: boolean; onClick: () => void }) {
  return <Link href={href} className="drawer-link" aria-current={current ? "page" : undefined} onClick={onClick}>{label}</Link>;
}

function AppMenu({ app, pathname }: { app: AppEntry; pathname: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const openNow = useRef<string | null>(null);
  const here = activeLink(app, pathname)?.href;

  const change = (next: string | null) => { openNow.current = next; setOpen(next); };

  return (
    <nav className="nav-menu" aria-label={`Menu ${app.label}`}>
      {app.menu.map((entry) => isGroup(entry) ? (
        <Menu key={entry.label} modal={false} open={open === entry.label} onOpenChange={(o) => change(o ? entry.label : null)}>
          <MenuTrigger className="nav-item" data-active={entry.items.some((i) => i.href === here)} onPointerEnter={() => { if (open) change(entry.label); }}>
            {entry.label}<ChevronDown aria-hidden="true" />
          </MenuTrigger>
          {/* Sliding from one open menu to the next must not hand focus back to the first. */}
          <MenuContent onCloseAutoFocus={(e) => { if (openNow.current) e.preventDefault(); }}>
            {entry.items.map((item) => <MenuLink key={item.href} href={item.href} aria-current={item.href === here ? "page" : undefined}>{item.label}</MenuLink>)}
          </MenuContent>
        </Menu>
      ) : (
        <Link key={entry.href} href={entry.href} className="nav-item" aria-current={entry.href === here ? "page" : undefined}>
          {entry.label}<Pending />
        </Link>
      ))}
    </nav>
  );
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className="nav-pending" data-pending="true" aria-hidden="true" /> : null;
}
