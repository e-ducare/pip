"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function ProgressSavedBanner({ redirectDelayMs = 1500 }: { redirectDelayMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      router.push("/protected");
      router.refresh();
    }, redirectDelayMs);
    return () => window.clearTimeout(timer);
  }, [router, redirectDelayMs]);

  return (
    <section
      role="status"
      aria-live="polite"
      className="mx-auto max-w-140 animate-in pt-20 pb-28 text-center duration-300 fade-in slide-in-from-bottom-3"
    >
      <div
        className="mx-auto mb-6 grid size-16 place-items-center rounded-full border border-grass bg-cucumber text-[28px] text-grass"
        aria-hidden="true"
      >
        ✓
      </div>
      <p className="mb-1.75 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
        In progress
      </p>
      <h2 className="text-[clamp(32px,5vw,48px)] leading-[1.1] font-bold tracking-[-0.04em] text-body">
        Progress Saved
      </h2>
      <p className="mx-auto mt-3.5 max-w-96 text-sm leading-relaxed text-grey-ink">
        Your form has been saved and can be resumed anytime from your dashboard. Redirecting you
        now…
      </p>
      <Link
        href="/protected"
        className="mt-7 inline-flex items-center gap-2 border-b border-grass pb-0.5 text-xs font-semibold text-grass hover:text-grass-dark"
      >
        Go to Dashboard now <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}

export function FormActionBar({
  submitLabel = "Submit request",
  saving = false,
  submitting = false,
  showSaveAndExit = true,
  onSaveAndExit,
  error = "",
  helperText,
}: {
  submitLabel?: string;
  saving?: boolean;
  submitting?: boolean;
  showSaveAndExit?: boolean;
  onSaveAndExit?: () => void;
  error?: string;
  helperText?: React.ReactNode;
}) {
  const busy = saving || submitting;

  return (
    <>
      <div className="mt-14 flex items-center justify-between gap-5 border-t border-grey-mid pt-6.25 max-sm:flex-col-reverse max-sm:items-stretch">
        <p className="text-[11px] text-grey-ink max-sm:text-right">
          {helperText ?? (
            <>
              <span className="text-[18px] leading-none text-grass">*</span> Required fields
            </>
          )}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 max-sm:flex-col max-sm:items-stretch">
          {showSaveAndExit && onSaveAndExit && (
            <button
              type="button"
              disabled={busy}
              onClick={onSaveAndExit}
              className="flex min-w-40 cursor-pointer items-center justify-center gap-2 rounded-[3px] border border-grey-mid bg-gallifrey px-5 py-3.75 text-[13px] leading-[normal] font-semibold text-body transition-colors duration-180 enabled:hover:border-grass enabled:hover:bg-cucumber disabled:cursor-wait disabled:opacity-65 max-sm:w-full"
            >
              <span>{saving ? "Saving…" : "Save & Exit"}</span>
            </button>
          )}
          <button
            className="flex min-w-47.5 cursor-pointer items-center justify-between gap-8 rounded-[3px] border border-grass bg-grass py-3.75 pr-4.25 pl-5 text-[13px] leading-[normal] font-bold text-gallifrey transition-[translate,background-color] duration-180 enabled:hover:-translate-y-0.5 enabled:hover:bg-grass-mid disabled:cursor-wait disabled:opacity-65 max-sm:w-full"
            type="submit"
            disabled={busy}
          >
            <span>{submitting ? "Submitting…" : submitLabel}</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
      <p className="mt-3.5 min-h-5 text-right text-xs font-medium text-red-600" role="alert">
        {error}
      </p>
    </>
  );
}
