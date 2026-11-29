"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { BookOpen, Globe2, Mic, PawPrint } from "lucide-react";
import type { LanguageCode } from "@/types/animal";

const PRIMARY_NAV = [
  { href: "/", label: "Overview" },
  { href: "/animals", label: "Animals" },
  { href: "/milk", label: "Records" },
];

const NAV_LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "gu", label: "ગુજરાતી" },
];

const LANGUAGE_STORAGE_KEY = "pashuvaani-language";
const LANGUAGE_CHANGE_EVENT = "pashuvaani:language-change";

function readLanguage(): LanguageCode {
  if (typeof window === "undefined") return "en";
  const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  return stored === "hi" || stored === "gu" ? stored : "en";
}

function subscribeToLanguage(onChange: () => void) {
  window.addEventListener(LANGUAGE_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(LANGUAGE_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function active(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const voice = path === "/assistant" || path.startsWith("/assistant/");
  const language = useSyncExternalStore(
    subscribeToLanguage,
    readLanguage,
    () => "en"
  );

  function changeLanguage(next: LanguageCode) {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
    window.dispatchEvent(
      new CustomEvent(LANGUAGE_CHANGE_EVENT, { detail: next })
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-[76px] max-w-[1440px] items-center justify-between gap-5 px-4 sm:px-6 xl:px-10">
          <Link href="/" className="flex shrink-0 items-center gap-3" aria-label="PashuVaani home">
            <Image
              src="/images/pashuvaani-logo-icon.png"
              alt=""
              aria-hidden="true"
              width={40}
              height={40}
              priority
              className="h-10 w-10 rounded-full object-cover"
            />
            <span className="text-[18px] font-semibold tracking-[-0.03em]">PashuVaani</span>
          </Link>

          <nav aria-label="Primary" className="hidden sm:flex flex-1 items-center justify-center">
            <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)]/75 p-1">
              {PRIMARY_NAV.map((item) => {
                const selected = active(path, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={selected ? "page" : undefined}
                    className={`rounded-lg px-5 py-2.5 text-sm transition-colors duration-150 ${
                      selected
                        ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                        : "font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>

          <div className="hidden sm:flex shrink-0 items-center gap-3">
            <label className="flex h-10 items-center gap-2 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-3 text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)]">
              <Globe2 className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Assistant language</span>
              <select
                aria-label="Assistant language"
                value={language}
                onChange={(event) => changeLanguage(event.target.value as LanguageCode)}
                className="max-w-[112px] cursor-pointer bg-transparent text-sm font-medium text-[var(--ink-primary)] outline-none"
              >
                {NAV_LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>{item.label}</option>
                ))}
              </select>
            </label>
            <Link
              href="/assistant"
              aria-current={voice ? "page" : undefined}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] shadow-sm transition-all duration-150 hover:-translate-y-px hover:bg-[var(--accent-hover)] active:translate-y-0"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              Speak
            </Link>
          </div>

          <Link
            href="/assistant"
            aria-current={voice ? "page" : undefined}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)] sm:hidden"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            Speak
          </Link>
        </div>
      </header>

      <main id="main-content" className="flex-1 pb-24 sm:pb-8">{children}</main>

      <footer className="hidden border-t border-[var(--border-hairline)] px-8 py-5 text-center text-xs text-[var(--ink-muted)] sm:block">
        A voice-first dairy record book · Speak naturally. Your records stay yours.
      </footer>

      <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-[var(--border-hairline)] bg-[var(--surface)]/95 pb-[env(safe-area-inset-bottom)] sm:hidden">
        <MobileTab href="/animals" label="Animals" active={active(path, "/animals")} icon={<PawPrint className="h-4 w-4" />} />
        <MobileTab href="/assistant" label="Speak" active={voice} icon={<Mic className="h-5 w-5" />} />
        <MobileTab href="/milk" label="Records" active={active(path, "/milk")} icon={<BookOpen className="h-4 w-4" />} />
      </nav>
    </div>
  );
}

function MobileTab({
  href,
  label,
  active: selected,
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
      aria-current={selected ? "page" : undefined}
      className={`flex min-h-14 flex-col items-center justify-center gap-1 text-xs ${
        selected ? "font-semibold text-[var(--accent)]" : "text-[var(--ink-muted)]"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}
