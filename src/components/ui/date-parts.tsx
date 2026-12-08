"use client";
import { useId, useMemo, useState } from "react";
import { useTOrEnglish } from "@/i18n/client";
import { dateLocale } from "@/i18n/config";
import { composeDate, MONTH_NAMES, splitDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Input, Label, Select } from "./form";

/**
 * Day + month + optional year, for birthdays and anniversaries people may not
 * want to give the year for. Submits one hidden field, `name`, as YYYY-MM-DD
 * (year-less dates use the placeholder year; see UNKNOWN_YEAR).
 */
export function DateParts({
  name,
  label,
  defaultValue,
  optional = true,
  error,
  hint,
  size = "md",
}: {
  name: string;
  label: string;
  defaultValue?: string | null;
  optional?: boolean;
  error?: string[] | string;
  hint?: string;
  size?: "md" | "lg";
}) {
  const id = useId();
  const t = useTOrEnglish();
  const months = useMemo(() => {
    if (t.locale === "en") return MONTH_NAMES;
    const f = new Intl.DateTimeFormat(dateLocale(t.locale), { month: "long", timeZone: "UTC" });
    return MONTH_NAMES.map((_, i) => f.format(new Date(Date.UTC(2024, i, 15))));
  }, [t.locale]);
  const [v, setV] = useState(() => splitDate(defaultValue));
  const value = composeDate(v.day, v.month, v.year);
  const msg = Array.isArray(error) ? error[0] : error;
  const local = value === "invalid" ? (v.day && v.month ? t("date.invalid") : t("date.needDayMonth")) : undefined;
  const shown = local && (v.day || v.month || v.year) ? local : msg;
  const h = size === "lg" ? "h-12 text-base" : undefined;
  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={shown ? `${id}-err` : `${id}-hint`}>
      <legend className="mb-1.5 text-[13px] font-medium text-sand-700">
        {label}
        {optional && <span className="ml-1 font-normal text-sand-400">{t("form.optional")}</span>}
      </legend>
      <input type="hidden" name={name} value={value} />
      <div className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-2">
        <div>
          <Label htmlFor={`${id}-d`} className="sr-only">
            {t("date.dayOf", { label })}
          </Label>
          <Select id={`${id}-d`} value={v.day} onChange={(e) => setV({ ...v, day: e.target.value })} className={h} aria-invalid={!!shown || undefined}>
            <option value="">{t("date.day")}</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={String(i + 1)}>
                {i + 1}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-m`} className="sr-only">
            {t("date.monthOf", { label })}
          </Label>
          <Select id={`${id}-m`} value={v.month} onChange={(e) => setV({ ...v, month: e.target.value })} className={h} aria-invalid={!!shown || undefined}>
            <option value="">{t("date.month")}</option>
            {months.map((m, i) => (
              <option key={m} value={String(i + 1)}>
                {m}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-y`} className="sr-only">
            {t("date.yearOf", { label })}
          </Label>
          <Input
            id={`${id}-y`}
            value={v.year}
            onChange={(e) => setV({ ...v, year: e.target.value.replace(/\D/g, "").slice(0, 4) })}
            inputMode="numeric"
            placeholder={t("date.year")}
            className={cn(h)}
            aria-invalid={!!shown || undefined}
          />
        </div>
      </div>
      {shown ? (
        <p id={`${id}-err`} className="text-[13px] text-danger" data-form-error="">
          {shown}
        </p>
      ) : (
        <p id={`${id}-hint`} className="text-[13px] text-sand-500">
          {hint ?? t("date.yearOptional")}
        </p>
      )}
    </fieldset>
  );
}
