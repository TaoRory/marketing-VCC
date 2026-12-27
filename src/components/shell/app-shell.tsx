"use client";

import {
  CalendarDays, CalendarRange, ChartColumn, Images, LayoutDashboard, ListTodo, LogOut, Megaphone, Menu, PanelLeft, Users,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useSessionValue } from "@/components/posts/session-store";
import { Drawer } from "@/components/ui";
import { roleLabel, vi } from "@/content/vi";
import type { Actor } from "@/domain/types";
import { SearchBox } from "./search-box";

const t = vi.nav;

type NavItem = { href: string; label: string; icon: LucideIcon };
const groups: { label: string; admin?: boolean; items: NavItem[] }[] = [
  { label: t.groups.overview, items: [
    { href: "/", label: t.dashboard, icon: LayoutDashboard },
    { href: "/tasks", label: t.tasks, icon: ListTodo },
  ] },
  { label: t.groups.content, items: [
    { href: "/year-plan", label: t.yearPlan, icon: CalendarRange },
    { href: "/plan", label: t.plan, icon: CalendarDays },
    { href: "/library", label: t.library, icon: Images },
  ] },
  { label: t.groups.reports, items: [{ href: "/reports", label: t.reports, icon: ChartColumn }] },
  { label: t.groups.admin, admin: true, items: [
    { href: "/settings/channels", label: t.channels, icon: Megaphone },
    { href: "/settings/members", label: t.members, icon: Users },
  ] },
];

export type AppShellProps = {
  user: Pick<Actor, "name" | "role" | "title">;
  activePath: string;
  /** Từ đang tìm, để ô tìm kiếm hiện lại đúng chữ. */
  query: string;
  signOut: () => Promise<void>;
  /** Nút chính trên thanh đầu, tùy vai trò. */
  action?: ReactNode;
  children: ReactNode;
};

const initial = (name: string) => (Array.from(name.trim())[0] ?? "").toLocaleUpperCase("vi");
const darkButton = "ui-target inline-flex shrink-0 cursor-pointer items-center justify-center rounded-ui text-side-ink hover:bg-side-hover";

/** compact: chỉ còn biểu tượng, nhãn vẫn có cho trình đọc màn hình và khi rê chuột. */
function Navigation({ admin, activePath, compact, onNavigate }: {
  admin: boolean; activePath: string; compact?: boolean; onNavigate?: () => void;
}) {
  return (
    <nav aria-label={t.menu} className={`grid gap-6 py-6 ${compact ? "px-3" : "px-4"}`}>
      {groups.filter(g => !g.admin || admin).map(group => (
        <div key={group.label}>
          <p className={compact ? "sr-only" : "mb-2 px-2.5 text-[0.6875rem]/4 font-semibold tracking-[0.09em] text-side-muted uppercase"}>
            {group.label}
          </p>
          <ul className="grid gap-0.5">
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = href === activePath || (href !== "/" && activePath.startsWith(`${href}/`));
              return (
                <li key={href}>
                  <Link href={href} title={compact ? label : undefined} aria-current={active ? "page" : undefined} onClick={onNavigate}
                    className={`flex h-11 items-center gap-3.5 rounded-ui font-medium ${compact ? "justify-center" : "px-2.5"} ${active
                      ? "bg-brand text-on-brand" : "text-side-ink hover:bg-side-hover"}`}>
                    <Icon size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
                    <span className={compact ? "sr-only" : ""}>{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Account({ user, signOut, compact }: Pick<AppShellProps, "user" | "signOut"> & { compact?: boolean }) {
  return (
    <section aria-label={t.account}
      className={`flex shrink-0 items-center gap-2 border-t border-side-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${compact ? "flex-col" : ""}`}>
      <span aria-hidden title={compact ? user.name : undefined}
        className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-meta font-semibold text-on-brand">
        {initial(user.name)}
      </span>
      <div className={compact ? "sr-only" : "min-w-0 flex-1"}>
        <p className="font-medium wrap-anywhere">{user.name}</p>
        <p className="text-meta text-side-muted">{roleLabel(user)}</p>
      </div>
      <form action={signOut}>
        <button type="submit" aria-label={t.signOut} title={t.signOut} className={darkButton}>
          <LogOut size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </form>
    </section>
  );
}

function Brand({ compact, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  return (
    <Link href="/" onClick={onNavigate} aria-label={t.brand} className="ui-target inline-flex items-center gap-2.5 rounded-ui text-body font-semibold whitespace-nowrap">
      <Image src="/vietcham-logo.png" alt="" width={32} height={32} loading="eager" className="size-8 shrink-0" />
      {!compact && t.brand}
    </Link>
  );
}

export function AppShell({ user, activePath, query, signOut, action, children }: AppShellProps) {
  const [open, setOpen] = useState(false);
  const [rail, setRail] = useSessionValue("vcc-nav-rail");
  const compact = rail === "1";
  const admin = user.role === "admin";
  const toggle = compact ? t.expand : t.collapse;
  return (
    <>
      <a href="#main" className="no-print sr-only z-50 bg-surface text-brand focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:p-3">
        {t.skip}
      </a>
      <aside className={`no-print ui-dark fixed inset-y-0 left-0 z-30 hidden flex-col bg-side text-side-ink xl:flex ${compact ? "w-17" : "w-68"}`}>
        <div className={`flex h-14 shrink-0 items-center border-b border-side-line ${compact ? "justify-center" : "px-4"}`}>
          <Brand compact={compact} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:var(--color-topbar-chip)_transparent] [scrollbar-width:thin]">
          <Navigation admin={admin} activePath={activePath} compact={compact} />
        </div>
        <Account user={user} signOut={signOut} compact={compact} />
      </aside>
      {open && (
        <Drawer open onClose={() => setOpen(false)} closeLabel={t.close} title={<Brand onNavigate={() => setOpen(false)} />}>
          <div className="flex min-h-full flex-col justify-between">
            <Navigation admin={admin} activePath={activePath} onNavigate={() => setOpen(false)} />
            <Account user={user} signOut={signOut} />
          </div>
        </Drawer>
      )}
      <div className={`print:pl-0 ${compact ? "xl:pl-17" : "xl:pl-68"}`}>
        {/* Góc bo của vùng nội dung gắn vào thanh đầu nên vẫn thấy khi cuộn. */}
        <header className="no-print sticky top-0 z-20 bg-topbar text-side-ink after:pointer-events-none after:absolute after:top-full after:left-0 after:size-4 after:bg-[radial-gradient(circle_at_100%_100%,transparent_calc(1rem_-_0.5px),var(--color-topbar)_1rem)] after:content-['']">
          <div className="ui-dark flex h-14 items-center gap-2 px-3 md:gap-3 md:px-4">
            <button type="button" aria-label={t.open} title={t.open} aria-haspopup="dialog" aria-expanded={open}
              onClick={() => setOpen(true)} className={`${darkButton} xl:hidden`}>
              <Menu size={20} aria-hidden />
            </button>
            <button type="button" aria-label={toggle} title={toggle} aria-expanded={!compact}
              onClick={() => setRail(compact ? null : "1")} className={`${darkButton} max-xl:hidden`}>
              <PanelLeft size={18} aria-hidden />
            </button>
            <SearchBox query={query} />
            {action}
            <span aria-hidden className="mx-1 hidden h-6 w-px bg-topbar-chip lg:block" />
            <p className="hidden max-w-52 shrink-0 items-center gap-2 font-medium lg:flex">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-topbar-chip text-meta font-semibold">{initial(user.name)}</span>
              <span className="truncate">{user.name}</span>
            </p>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto max-w-[100rem] px-gutter py-5 pb-12 focus-visible:outline-none md:py-7">
          {children}
        </main>
      </div>
    </>
  );
}
