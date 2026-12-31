import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listProjectsForDashboard } from "@/lib/projects";
import { ExportProjectButton } from "./_components/export-project-button";

const displayDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  return Number.isNaN(date.getTime()) ? isoTimestamp : displayDateFormatter.format(date);
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  in_progress: {
    label: "In Progress",
    className: "border-courgette bg-cucumber text-grass-dark",
  },
  submitted: {
    label: "Submitted",
    className: "border-grey-mid bg-grey-light text-body",
  },
  needs_revision: {
    label: "Needs Revision",
    className: "border-red-300 bg-red-50 text-red-700",
  },
  approved: {
    label: "Approved",
    className: "border-grass/30 bg-cucumber text-grass-dark",
  },
};

export default async function ProtectedPage() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/auth/login");
  }

  const { inProgress, submitted } = await listProjectsForDashboard(session.user);
  const hasAnyProjects = inProgress.length > 0 || submitted.length > 0;

  return (
    <section className="flex w-full max-w-220 flex-col gap-10 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[clamp(32px,5vw,42px)] leading-[1.15] font-normal tracking-[-0.025em] text-black">
            Welcome {session.user.name || "there"}
          </h1>
          {!hasAnyProjects && (
            <p className="mt-2 max-w-md text-lg leading-[1.35] text-grey-ink">
              You can begin by creating a new project.
            </p>
          )}
        </div>
        <Link
          href="/protected/projects/new"
          className="inline-flex h-10 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          ＋ New project
        </Link>
      </div>

      {inProgress.length > 0 && (
        <section aria-labelledby="in-progress-heading" className="space-y-3.5">
          <h2
            id="in-progress-heading"
            className="text-xs font-bold tracking-[0.14em] text-grass uppercase"
          >
            In Progress ({inProgress.length})
          </h2>
          <div className="grid gap-3">
            {inProgress.map((item) => {
              const formLabel =
                item.projectType === "sponsorship"
                  ? "Sponsorship Form In Progress"
                  : "Infrastructure Form In Progress";
              const badge = STATUS_BADGE[item.status] ?? STATUS_BADGE.in_progress;

              return (
                <article
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-courgette bg-gallifrey p-5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <p className="text-xs font-bold tracking-[0.06em] text-grass-dark uppercase">
                        {formLabel}
                      </p>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold tracking-tight text-body">{item.title}</h3>
                    <p className="text-xs text-grey-ink">
                      Program: <span className="font-medium text-body">{item.programName}</span> ·
                      Started on {formatDate(item.createdAt)}
                    </p>
                  </div>
                  <Link
                    href={`/protected/projects/${item.id}`}
                    className="inline-flex shrink-0 items-center gap-2 rounded-[3px] border border-grass bg-grass px-4 py-2.5 text-xs font-bold text-gallifrey transition-colors hover:bg-grass-mid"
                  >
                    Go to Form <span aria-hidden="true">→</span>
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {submitted.length > 0 && (
        <section aria-labelledby="submitted-heading" className="space-y-3.5">
          <h2
            id="submitted-heading"
            className="text-xs font-bold tracking-[0.14em] text-grey-ink uppercase"
          >
            Submitted ({submitted.length})
          </h2>
          <div className="grid gap-3">
            {submitted.map((item) => {
              const badge = STATUS_BADGE[item.status] ?? STATUS_BADGE.submitted;
              const typeLabel =
                item.projectType === "sponsorship" ? "Sponsorship" : "Infrastructure";
              return (
                <article
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-grey-mid bg-gallifrey p-5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <p className="text-xs font-semibold tracking-[0.06em] text-grey-ink uppercase">
                        {typeLabel}
                      </p>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold tracking-tight text-body">{item.title}</h3>
                    <p className="text-xs text-grey-ink">
                      Program: <span className="font-medium text-body">{item.programName}</span> ·
                      Submitted on {formatDate(item.submittedAt ?? item.createdAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {item.status === "approved" && item.isFullyApproved && (
                      <ExportProjectButton projectId={item.id} />
                    )}
                    <Link
                      href={`/protected/projects/${item.id}`}
                      className="inline-flex shrink-0 items-center gap-2 rounded-[3px] border border-grey-mid bg-gallifrey px-4 py-2.5 text-xs font-semibold text-body transition-colors hover:border-grass hover:bg-cucumber"
                    >
                      View <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </section>
  );
}
