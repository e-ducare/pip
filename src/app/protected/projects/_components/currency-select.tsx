"use client";

import { cn } from "cn";
import { CURRENCY_META, PROJECT_CURRENCIES, type ProjectCurrency } from "@/lib/project-validation";

export { CURRENCY_META };

export function CurrencySelect({
  id = "project-currency",
  label = "Currency",
  value,
  onChange,
  disabled = false,
  required = false,
  className,
}: {
  id?: string;
  label?: string;
  value: ProjectCurrency;
  onChange: (currency: ProjectCurrency) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <label htmlFor={id} className="text-xs font-semibold tracking-wide text-body uppercase">
        {label}
        {required && (
          <>
            {" "}
            <span className="text-grass" aria-hidden="true">
              *
            </span>
          </>
        )}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as ProjectCurrency)}
        className="cursor-pointer rounded-lg border border-grey-mid bg-gallifrey px-3 py-2 text-sm font-medium text-body outline-none transition-colors focus:border-grass focus:ring-3 focus:ring-grass/15 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {PROJECT_CURRENCIES.map((code) => (
          <option key={code} value={code}>
            {CURRENCY_META[code].label}
          </option>
        ))}
      </select>
    </div>
  );
}
