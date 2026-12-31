import Link from "next/link";
import {
  CURRENCY_META,
  NARRATIVE_FIELD_KEYS,
  NARRATIVE_FIELD_LABELS,
  SPONSORSHIP_COST_KEYS,
  SPONSORSHIP_COST_LABELS,
  formatDateDDMMYYYY,
  type ProjectCurrency,
} from "@/lib/project-validation";
import type { ProjectDetail } from "@/lib/projects";

function formatMoney(raw: string | null | undefined, currency: ProjectCurrency): string {
  if (raw === null || raw === undefined || raw === "") return "—";
  const value = Number(raw);
  if (!Number.isFinite(value)) return "—";
  const decimals = CURRENCY_META[currency].decimals;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

const displayDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function SponsorshipReadOnlyView({
  project,
  showDataroomLink = true,
}: {
  project: ProjectDetail;
  showDataroomLink?: boolean;
}) {
  const s = project.sponsorship;
  const submittedDate = project.submittedAt
    ? displayDateFormatter.format(new Date(project.submittedAt))
    : displayDateFormatter.format(new Date(project.createdAt));

  return (
    <main className="space-y-8 pb-16">
      <section className="rounded-xl border border-grey-mid bg-gallifrey p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
              {project.programName} · Sponsorship
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-[-0.04em] text-body">
              {project.title}
            </h1>
            <p className="mt-1.5 text-sm text-grey-ink">
              Submitted on {submittedDate}
              {project.location ? ` · ${project.location}` : ""}
              {s?.projectDurationMonths ? ` · ${s.projectDurationMonths} months` : ""}
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-courgette bg-cucumber px-3 py-1 text-xs font-semibold text-grass-dark capitalize">
            {project.status.replace("_", " ")}
          </span>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-grey-mid pt-5 sm:grid-cols-3">
          <div>
            <dt className="text-[10px] font-bold tracking-[0.12em] text-grey-ink uppercase">
              Students
            </dt>
            <dd className="mt-1 text-xl font-bold text-body tabular-nums">
              {project.sponsorshipStudents.length}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold tracking-[0.12em] text-grey-ink uppercase">
              Total ({project.currency})
            </dt>
            <dd className="mt-1 text-xl font-bold text-grass-dark tabular-nums">
              {formatMoney(s?.totalLocal, project.currency)} {project.currency}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold tracking-[0.12em] text-grey-ink uppercase">
              Duration
            </dt>
            <dd className="mt-1 text-xl font-bold text-body tabular-nums">
              {s?.projectDurationMonths ? `${s.projectDurationMonths} mo` : "—"}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link
            href="/protected"
            className="inline-flex items-center gap-2 rounded-[3px] border border-grey-mid bg-gallifrey px-4 py-2 text-xs font-semibold text-body hover:border-grass hover:bg-cucumber"
          >
            ← Back to Dashboard
          </Link>
          {showDataroomLink && (
            <Link
              href={`/protected/projects/${project.id}/dataroom`}
              className="inline-flex items-center gap-2 rounded-[3px] border border-grass bg-grass px-4 py-2 text-xs font-semibold text-gallifrey hover:bg-grass-mid"
            >
              Open Project Dataroom →
            </Link>
          )}
        </div>
      </section>

      {s && (
        <section className="space-y-4">
          {NARRATIVE_FIELD_KEYS.map((key) => (
            <article key={key} className="rounded-xl border border-grey-mid bg-gallifrey p-5">
              <h2 className="text-xs font-bold tracking-[0.12em] text-grey-ink uppercase">
                {NARRATIVE_FIELD_LABELS[key]}
              </h2>
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-body">
                {s[key] || "—"}
              </p>
            </article>
          ))}
        </section>
      )}

      <section className="overflow-x-auto rounded-xl border border-grey-mid bg-gallifrey">
        <table className="w-max min-w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-grey-mid bg-grey-light text-[10px] font-semibold tracking-[0.07em] text-grey-ink uppercase">
              <th className="border-r border-grey-mid px-3 py-3 text-center">#</th>
              <th className="border-r border-grey-mid px-3 py-3 text-left">First Name</th>
              <th className="border-r border-grey-mid px-3 py-3 text-left">Surname</th>
              <th className="border-r border-grey-mid px-3 py-3 text-left">School</th>
              <th className="border-r border-grey-mid px-3 py-3 text-left">Age</th>
              <th className="border-r border-grey-mid px-3 py-3 text-left">Grade</th>
              <th className="border-r border-grey-mid px-3 py-3 text-left">Next Grade</th>
              <th className="border-r border-grey-mid px-3 py-3 text-center">Sib. Tot / Can</th>
              <th className="border-r border-grey-mid px-3 py-3 text-center">Boarding</th>
              {SPONSORSHIP_COST_KEYS.map((key) => (
                <th key={key} className="border-r border-grey-mid px-3 py-3 text-right">
                  {SPONSORSHIP_COST_LABELS[key]}
                </th>
              ))}
              <th className="px-3 py-3 text-right">Total ({project.currency})</th>
            </tr>
          </thead>
          <tbody>
            {project.sponsorshipStudents.map((student, index) => (
              <tr key={student.id} className="border-b border-grey-mid last:border-b-0">
                <td className="border-r border-grey-mid px-3 py-3 text-center text-xs text-grey-ink">
                  {index + 1}
                </td>
                <td className="border-r border-grey-mid px-3 py-3 font-medium">
                  {student.firstname || "—"}
                </td>
                <td className="border-r border-grey-mid px-3 py-3 font-medium">
                  {student.surname || "—"}
                </td>
                <td className="border-r border-grey-mid px-3 py-3">{student.schoolName || "—"}</td>
                <td className="border-r border-grey-mid px-3 py-3 tabular-nums">
                  {student.age || "—"}
                </td>
                <td className="border-r border-grey-mid px-3 py-3">{student.grade || "—"}</td>
                <td className="border-r border-grey-mid px-3 py-3 tabular-nums">
                  {formatDateDDMMYYYY(student.nextGradeDate) || "—"}
                </td>
                <td className="border-r border-grey-mid px-3 py-3 text-center tabular-nums">
                  {student.siblingsTotal || "—"} / {student.siblingsAtCanaan || "—"}
                </td>
                <td className="border-r border-grey-mid px-3 py-3 text-center">
                  {student.isBoarding ? "Yes" : "No"}
                </td>
                {SPONSORSHIP_COST_KEYS.map((key) => (
                  <td
                    key={key}
                    className="border-r border-grey-mid px-3 py-3 text-right tabular-nums"
                  >
                    {formatMoney(student[key], project.currency)}
                  </td>
                ))}
                <td className="px-3 py-3 text-right font-bold text-grass-dark tabular-nums">
                  {formatMoney(student.totalLocal, project.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
