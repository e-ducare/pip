"use client";

import Link from "next/link";

export function SubmittedConfirmation({
  title = "Your form has been submitted.",
  description,
  projectId,
  secondaryAction,
}: {
  title?: string;
  description: string;
  projectId?: string | null;
  secondaryAction?: React.ReactNode;
}) {
  return (
    <section className="max-w-150 animate-in pt-25 pb-35 duration-500 fade-in slide-in-from-bottom-[18px] max-sm:pt-18">
      <div
        className="mb-9 grid size-16 place-items-center rounded-full border border-grass text-[30px] text-grass"
        aria-hidden="true"
      >
        ✓
      </div>
      <p className="mb-1.75 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
        Request received
      </p>
      <h2 className="mb-4.5 text-[clamp(40px,7vw,72px)] leading-[1.08] font-bold tracking-[-0.045em]">
        {title}
      </h2>
      <p className="max-w-110 leading-[1.6] text-grey-ink">{description}</p>
      <div className="mt-9.5 flex flex-wrap items-center gap-6">
        <Link
          href="/protected"
          className="inline-flex items-center gap-2 rounded-[3px] border border-grass bg-grass px-5 py-3 text-xs font-bold text-gallifrey transition-colors hover:bg-grass-mid"
        >
          Go to Dashboard <span aria-hidden="true">→</span>
        </Link>
        {projectId && (
          <Link
            href={`/protected/projects/${projectId}`}
            className="border-b border-grass pb-1 text-xs leading-[normal] font-semibold text-grass hover:text-grass-dark"
          >
            View project details <span aria-hidden="true">↗</span>
          </Link>
        )}
        {secondaryAction}
      </div>
    </section>
  );
}
