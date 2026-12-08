"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useTOrEnglish } from "@/i18n/client";
import { THEME_COOKIE, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { saveThemeAction } from "@/server/theme";

function readCookie(): Theme {
  const m = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark|system)`));
  return (m?.[1] as Theme) ?? "system";
}

const listeners = new Set<() => void>();

/** Persists the preference locally (cookie, read by the pre-paint script) and applies it. */
function setTheme(t: Theme) {
  document.cookie = `${THEME_COOKIE}=${t}; path=/; max-age=31536000; samesite=lax`;
  applyTheme(t);
  listeners.forEach((l) => l());
}

export function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/**
 * Mounted once in the root layout. Re-applies the saved preference after every
 * client-side navigation (the pre-paint script only runs on full page loads —
 * e.g. sign-in sets the account's theme cookie and then navigates client-side)
 * and follows OS changes while the preference is "system".
 */
export function ThemeSync() {
  const pathname = usePathname();
  useEffect(() => {
    applyTheme(readCookie());
    listeners.forEach((l) => l());
  }, [pathname]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => readCookie() === "system" && applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return null;
}

const OPTIONS: { value: Theme; label: "theme.system" | "theme.light" | "theme.dark"; icon: typeof Sun }[] = [
  { value: "system", label: "theme.system", icon: Monitor },
  { value: "light", label: "theme.light", icon: Sun },
  { value: "dark", label: "theme.dark", icon: Moon },
];

export function ThemeSwitcher({ className, compact }: { className?: string; compact?: boolean }) {
  const theme = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readCookie,
    () => null,
  );
  const t = useTOrEnglish();
  const choose = (v: Theme) => {
    setTheme(v);
    void saveThemeAction(v);
  };
  return (
    <div role="radiogroup" aria-label={t("theme.appearance")} className={cn("inline-flex rounded-lg bg-sand-100 p-1", className)}>
      {OPTIONS.map((o) => {
        const Icon = o.icon;
        const active = theme === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={t(o.label)}
            title={t(o.label)}
            onClick={() => choose(o.value)}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
              active ? "bg-surface text-ink shadow-card" : "text-sand-500 hover:text-ink",
              compact && "flex-1 justify-center",
            )}
          >
            <Icon className="size-4" />
            {!compact && t(o.label)}
          </button>
        );
      })}
    </div>
  );
}

const isDark = () => document.documentElement.classList.contains("dark");

/** One-tap light/dark toggle (for compact places like the marketing nav). Saved like the full switcher. */
export function ThemeToggle({ className }: { className?: string }) {
  // Subscribe to theme changes so the icon stays in sync with the switcher elsewhere.
  const dark = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      const mq = matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", cb);
      return () => {
        listeners.delete(cb);
        mq.removeEventListener("change", cb);
      };
    },
    isDark,
    () => false,
  );
  const t = useTOrEnglish();
  const next: Theme = dark ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => {
        setTheme(next);
        void saveThemeAction(next);
      }}
      aria-label={dark ? t("theme.toLight") : t("theme.toDark")}
      title={dark ? t("theme.lightMode") : t("theme.darkMode")}
      className={cn("grid size-9 place-items-center rounded-md text-sand-600 transition-colors hover:bg-sand-200/60 hover:text-ink", className)}
    >
      {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
}
