"use client";
import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLanguageAction } from "@/i18n/actions";
import { useT } from "@/i18n/client";
import { LOCALE_NAMES, LOCALES } from "@/i18n/config";
import { cn } from "@/lib/utils";

/** A small language switcher: remembers the choice and reloads the page in that language. */
export function LanguagePicker({ className }: { className?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className={cn("inline-flex items-center gap-1.5 text-[13px] text-sand-600", pending && "opacity-60", className)}>
      <Languages className="size-4" aria-hidden />
      <span className="sr-only">{t("lang.label")}</span>
      <select
        value={t.locale}
        disabled={pending}
        onChange={(e) =>
          start(async () => {
            await setLanguageAction(e.target.value);
            router.refresh();
          })
        }
        className="cursor-pointer rounded-md bg-transparent py-1 pr-1 text-[13px] font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        data-testid="language-picker"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
