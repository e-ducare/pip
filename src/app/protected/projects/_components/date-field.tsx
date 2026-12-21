"use client";

import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatDateDDMMYYYY } from "@/lib/project-validation";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const longDateFormatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function parseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function toISODate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function formatDisplayDate(value: string) {
  const date = parseDate(value);
  return date ? shortDateFormatter.format(date) : "";
}

export function DateField({
  name,
  label,
  value,
  onChange,
  error = "",
  required = false,
  disabled = false,
  compact = false,
  className = "mt-10.5 max-sm:mt-8.5 w-full",
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<"month" | "year" | null>(null);
  const [viewDate, setViewDate] = useState(() => startOfMonth(parseDate(value) ?? new Date()));
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedDate = parseDate(value);
  const todayValue = toISODate(new Date());
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const leadingDays = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(year, month, index - leadingDays + 1);
    return {
      date,
      value: toISODate(date),
      outside: index < leadingDays || index >= leadingDays + daysInMonth,
    };
  });
  const currentYear = new Date().getFullYear();
  const firstYear = Math.min(currentYear, year);
  const lastYear = Math.max(currentYear + 20, year);
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);

  useEffect(() => {
    if (!open || !compact) return;

    function updatePosition() {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dialogWidth = 288;
      const dialogHeight = 320;
      const left = Math.min(
        Math.max(8, rect.left),
        Math.max(8, window.innerWidth - dialogWidth - 8),
      );
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= dialogHeight || rect.top < dialogHeight
          ? rect.bottom + 6
          : Math.max(8, rect.top - dialogHeight - 6);
      setPopoverStyle({ position: "fixed", top, left, zIndex: 60 });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, compact]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !dialogRef.current?.contains(target)) {
        setOpen(false);
        setMenu(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (menu) {
        setMenu(null);
        return;
      }
      setOpen(false);
      buttonRef.current?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, menu]);

  useEffect(() => {
    if (!menu) return;

    function handlePointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    }

    menuRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [menu]);

  function toggleCalendar() {
    setMenu(null);
    if (!open) setViewDate(startOfMonth(selectedDate ?? new Date()));
    setOpen((current) => !current);
  }

  function changeMonth(offset: number) {
    setMenu(null);
    setViewDate((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function showCurrentMonth() {
    setMenu(null);
    setViewDate(startOfMonth(new Date()));
  }

  function selectDate(date: Date) {
    setMenu(null);
    onChange(toISODate(date));
    setViewDate(startOfMonth(date));
    setOpen(false);
    buttonRef.current?.focus();
  }

  const calendarDialog = open ? (
    <div
      ref={dialogRef}
      id={`${name}-calendar`}
      role="dialog"
      aria-label={`Choose a date for ${label}`}
      style={compact ? popoverStyle : undefined}
      className={cn(
        "w-72 origin-top-left animate-in rounded-lg border border-grey-mid bg-gallifrey p-3.5 shadow-[0_18px_45px_rgb(28_53_87_/_14%)] duration-150 fade-in-0 zoom-in-95",
        !compact && "absolute top-[calc(100%+0.5rem)] left-0 z-30",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div ref={menuRef} className="flex items-center gap-1">
          <div className="relative">
            <button
              type="button"
              className={cn(
                "flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-1 text-sm font-bold text-body transition-colors duration-150 hover:bg-cucumber hover:text-grass focus-visible:bg-cucumber",
                menu === "month" && "bg-cucumber text-grass",
              )}
              aria-haspopup="listbox"
              aria-expanded={menu === "month"}
              aria-controls={`${name}-month-list`}
              onClick={() => setMenu(menu === "month" ? null : "month")}
            >
              {MONTHS[month]}
              <svg
                className="size-3 text-grey-ink"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {menu === "month" && (
              <div
                id={`${name}-month-list`}
                role="listbox"
                aria-label="Select month"
                className="absolute top-[calc(100%+0.25rem)] left-0 z-40 max-h-44 w-20 overflow-y-auto rounded-md border border-grey-mid bg-gallifrey p-1 shadow-[0_10px_28px_rgb(28_53_87_/_16%)]"
              >
                {MONTHS.map((monthName, index) => (
                  <button
                    key={monthName}
                    type="button"
                    role="option"
                    aria-selected={index === month}
                    className={cn(
                      "flex h-8 w-full cursor-pointer items-center rounded px-2 text-left text-xs text-body transition-colors duration-150 hover:bg-cucumber",
                      index === month && "bg-grass font-semibold text-gallifrey hover:bg-grass-mid",
                    )}
                    onClick={() => {
                      setViewDate(new Date(year, index, 1));
                      setMenu(null);
                    }}
                  >
                    {monthName}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="relative">
            <button
              type="button"
              className={cn(
                "flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-1 text-sm font-bold text-body transition-colors duration-150 hover:bg-cucumber hover:text-grass focus-visible:bg-cucumber",
                menu === "year" && "bg-cucumber text-grass",
              )}
              aria-haspopup="listbox"
              aria-expanded={menu === "year"}
              aria-controls={`${name}-year-list`}
              onClick={() => setMenu(menu === "year" ? null : "year")}
            >
              {year}
              <svg
                className="size-3 text-grey-ink"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {menu === "year" && (
              <div
                id={`${name}-year-list`}
                role="listbox"
                aria-label="Select year"
                className="absolute top-[calc(100%+0.25rem)] left-0 z-40 max-h-44 w-20 overflow-y-auto rounded-md border border-grey-mid bg-gallifrey p-1 shadow-[0_10px_28px_rgb(28_53_87_/_16%)]"
              >
                {years.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={option === year}
                    className={cn(
                      "flex h-8 w-full cursor-pointer items-center rounded px-2 text-left text-xs text-body transition-colors duration-150 hover:bg-cucumber",
                      option === year && "bg-grass font-semibold text-gallifrey hover:bg-grass-mid",
                    )}
                    onClick={() => {
                      setViewDate(new Date(option, month, 1));
                      setMenu(null);
                    }}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            className="cursor-pointer rounded-md px-1.5 py-1 text-[11px] font-semibold text-grey-ink transition-colors duration-150 hover:bg-cucumber hover:text-body focus-visible:bg-cucumber"
            aria-label="Go to the current month"
            onClick={showCurrentMonth}
          >
            Now
          </button>
          <button
            type="button"
            className="grid size-7 cursor-pointer place-items-center rounded-md text-grey-ink transition-colors duration-150 hover:bg-cucumber hover:text-body focus-visible:bg-cucumber"
            aria-label="Previous month"
            onClick={() => changeMonth(-1)}
          >
            <svg
              className="size-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            className="grid size-7 cursor-pointer place-items-center rounded-md text-grey-ink transition-colors duration-150 hover:bg-cucumber hover:text-body focus-visible:bg-cucumber"
            aria-label="Next month"
            onClick={() => changeMonth(1)}
          >
            <svg
              className="size-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((weekday) => (
          <span
            key={weekday}
            className="grid h-7 place-items-center text-[10px] font-semibold tracking-[0.08em] text-grey-ink"
          >
            {weekday}
          </span>
        ))}
        {days.map((day) => {
          const isSelected = day.value === value;
          const isToday = day.value === todayValue;
          const isUnavailable = day.value <= todayValue;
          return (
            <button
              key={day.value}
              type="button"
              className={cn(
                "grid size-8 place-items-center rounded-md text-xs transition-colors duration-150 outline-none",
                isUnavailable
                  ? "cursor-not-allowed text-grey-ink/35"
                  : day.outside
                    ? "text-grey-ink/50 hover:bg-cucumber focus-visible:bg-cucumber"
                    : isSelected
                      ? "bg-grass font-semibold text-gallifrey hover:bg-grass-mid"
                      : "hover:bg-cucumber focus-visible:bg-cucumber",
                isToday && !isSelected && "font-bold text-grass ring-1 ring-grass/35 ring-inset",
              )}
              aria-label={longDateFormatter.format(day.date)}
              aria-pressed={isSelected}
              aria-current={isToday ? "date" : undefined}
              disabled={isUnavailable}
              onClick={() => selectDate(day.date)}
            >
              {day.date.getDate()}
            </button>
          );
        })}
      </div>

      {value && (
        <div className="mt-2.5 flex items-center justify-between border-t border-grey-mid pt-2">
          <span className="text-[11px] text-grey-ink">{formatDateDDMMYYYY(value)}</span>
          <button
            type="button"
            className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-semibold text-grey-ink hover:bg-cucumber hover:text-body"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  ) : null;

  if (compact) {
    return (
      <div ref={containerRef} className="relative h-full w-full">
        <button
          ref={buttonRef}
          id={name}
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? `${name}-calendar` : undefined}
          disabled={disabled}
          onClick={toggleCalendar}
          className={cn(
            "flex min-h-13.75 w-full cursor-pointer items-center justify-between gap-2 bg-gallifrey px-3 py-2 text-left text-sm transition-colors hover:bg-grey-light focus:bg-grey-light focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
            !value && "text-grey-ink",
          )}
        >
          <span className="whitespace-nowrap tabular-nums">
            {value ? formatDateDDMMYYYY(value) : "DD/MM/YYYY"}
          </span>
          <svg
            className="size-3.5 shrink-0 text-grass"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M16 3v4M8 3v4M3 10h18" />
          </svg>
        </button>
        {calendarDialog && typeof document !== "undefined"
          ? createPortal(calendarDialog, document.body)
          : null}
      </div>
    );
  }

  return (
    <section className={className}>
      <p id={`${name}-label`} className="mb-3.25 block text-lg font-semibold tracking-tight">
        {label}
        {required && (
          <>
            {" "}
            <span className="text-grass" aria-hidden="true">
              *
            </span>
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div ref={containerRef} className="relative">
          <button
            ref={buttonRef}
            id={name}
            type="button"
            className={cn(
              "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-grey-mid bg-gallifrey px-4 text-[13px] leading-[normal] font-semibold text-body transition-colors duration-180 hover:border-grass hover:bg-cucumber focus-visible:border-grass focus-visible:ring-3 focus-visible:ring-grass/20 focus-visible:outline-none aria-expanded:border-grass aria-expanded:bg-cucumber disabled:cursor-not-allowed disabled:opacity-50",
              error && "border-red-400 focus-visible:border-red-400 focus-visible:ring-red-400/20",
            )}
            aria-describedby={error ? `${name}-label ${name}-error` : `${name}-label`}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? `${name}-calendar` : undefined}
            aria-invalid={Boolean(error)}
            aria-required={required}
            disabled={disabled}
            onClick={toggleCalendar}
          >
            <svg
              className="size-4 text-grass"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M16 3v4M8 3v4M3 10h18" />
            </svg>
            <span>Select Date</span>
          </button>
          {calendarDialog}
        </div>
        {value && (
          <span
            className="inline-flex min-h-11 items-center rounded-lg border border-courgette bg-cucumber px-3.5 text-sm font-semibold text-body tabular-nums"
            aria-live="polite"
          >
            {formatDisplayDate(value)}
          </span>
        )}
      </div>
      {error && (
        <p id={`${name}-error`} className="mt-2 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
