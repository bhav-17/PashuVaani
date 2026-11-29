"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock,
  Droplets,
  HeartPulse,
  Home,
  Mic,
  PawPrint,
  Settings,
} from "lucide-react";

const PRIMARY_NAV = [
  { href: "/", label: "Overview" },
  { href: "/animals", label: "Animals" },
  { href: "/milk", label: "Production" },
  { href: "/reminders", label: "Care & reminders" },
  { href: "/health", label: "Health" },
];

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isVoicePage = pathname === "/assistant";
  const animalPageMatch = pathname.match(/^\/animals\/(\d+)$/);
  const voiceHref = animalPageMatch
    ? `/assistant?animalId=${animalPageMatch[1]}`
    : "/assistant";

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Quiet Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand Wordmark */}
          <Link
            href="/"
            className="flex items-center gap-3 rounded-lg focus-visible:outline-2"
          >
            <Image
              src="/images/pashuvaani-logo-icon.png"
              alt=""
              aria-hidden="true"
              width={36}
              height={36}
              priority
              className="h-9 w-9 rounded-full object-cover"
            />
            <span className="text-[17px] font-semibold leading-none tracking-[-0.01em] text-[var(--ink-primary)]">
              PashuVaani
            </span>
          </Link>

          {/* Desktop Primary Links */}
          <nav aria-label="Primary" className="hidden lg:flex items-center gap-1">
            {PRIMARY_NAV.map((item) => {
              const active = isRouteActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex h-9 items-center rounded-lg px-3 text-sm transition-colors duration-150 ${
                    active
                      ? "bg-[var(--surface-raised)] font-medium text-[var(--ink-primary)]"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)]/60 hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right Actions: Single Primary Voice Button + Quiet Settings */}
          <div className="flex items-center gap-2">
            <Link
              href={voiceHref}
              aria-current={isVoicePage ? "page" : undefined}
              className={`hidden sm:inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors duration-150 ${
                isVoicePage
                  ? "bg-[var(--accent-hover)] text-[var(--accent-ink)] ring-2 ring-[var(--accent)]/30 ring-offset-2 ring-offset-[var(--bg-page)]"
                  : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              }`}
            >
              <Mic className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Voice assistant</span>
            </Link>

            <Link
              href="/settings"
              aria-label="Farm settings"
              aria-current={pathname === "/settings" ? "page" : undefined}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors duration-150 ${
                pathname === "/settings"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "border-[var(--border-control)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Settings className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1 pb-24 lg:pb-16">
        {children}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden lg:block border-t border-[var(--border-hairline)] bg-[var(--bg-page)]">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between px-8 py-6 text-xs text-[var(--ink-muted)]">
          <div className="flex items-center gap-3">
            <Image
              src="/images/pashuvaani-logo-icon.png"
              alt=""
              aria-hidden="true"
              width={20}
              height={20}
              className="h-5 w-5 rounded-full object-cover"
            />
            <span className="font-medium text-[var(--ink-secondary)]">
              PashuVaani
            </span>
            <span aria-hidden="true">·</span>
            <span>Daily livestock ledger grounded in your farm records</span>
          </div>
          <div className="flex items-center gap-6">
            <Link
              href="/health"
              className="transition-colors duration-150 hover:text-[var(--ink-primary)]"
            >
              Health ledger
            </Link>
            <Link
              href="/settings"
              className="transition-colors duration-150 hover:text-[var(--ink-primary)]"
            >
              Farm settings
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--surface)]/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 py-2">
          <MobileTab
            href="/"
            label="Overview"
            active={pathname === "/"}
            icon={<Home className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
          />
          <MobileTab
            href="/animals"
            label="Animals"
            active={isRouteActive(pathname, "/animals")}
            icon={<PawPrint className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
          />

          <div className="flex flex-col items-center -mt-4">
            <Link
              href={voiceHref}
              aria-label="Voice assistant"
              aria-current={isVoicePage ? "page" : undefined}
              className={`flex h-12 w-12 items-center justify-center rounded-full border-4 border-[var(--bg-page)] transition-colors duration-150 ${
                isVoicePage
                  ? "bg-[var(--accent-hover)] text-[var(--accent-ink)]"
                  : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              }`}
            >
              <Mic className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </Link>
            <span
              className={`mt-1 text-xs leading-none ${
                isVoicePage
                  ? "font-medium text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              Voice
            </span>
          </div>

          <MobileTab
            href="/milk"
            label="Milk"
            active={isRouteActive(pathname, "/milk")}
            icon={<Droplets className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
          />
          <MobileTab
            href="/reminders"
            label="Care"
            active={
              isRouteActive(pathname, "/reminders") ||
              isRouteActive(pathname, "/health")
            }
            icon={
              pathname.startsWith("/health") ? (
                <HeartPulse className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <CalendarClock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              )
            }
          />
        </div>
      </nav>
    </div>
  );
}

function MobileTab({
  href,
  label,
  active,
  icon,
}: {
  href: string;
  label: string;
  active: boolean;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 transition-colors duration-150 ${
        active
          ? "font-medium text-[var(--accent)]"
          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
      }`}
    >
      {icon}
      <span className="text-xs leading-none">{label}</span>
    </Link>
  );
}
