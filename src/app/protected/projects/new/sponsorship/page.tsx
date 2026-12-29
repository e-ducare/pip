import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { findInProgressSponsorshipForUser, listProgramsForUser } from "@/lib/projects";
import { SponsorshipForm } from "../sponsorship-form";

const displayDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export default async function NewSponsorshipPage({
  searchParams,
}: {
  searchParams: Promise<{ programId?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/login");
  }

  const { programId } = await searchParams;
  const programs = await listProgramsForUser(session.user);

  const selectedProgram =
    (programId ? programs.find((program) => program.id === programId) : undefined) ??
    (programs.length === 1 ? programs[0] : undefined);

  if (!selectedProgram) {
    return (
      <main className="mx-auto max-w-145 py-12">
        <section className="rounded-xl border border-grey-mid bg-gallifrey p-7">
          <p className="text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            Sponsorship form
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.03em]">Select a program first</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-grey-ink">
            Start from the New Project flow so we can link this sponsorship form to the right
            program.
          </p>
          <div className="mt-6">
            <Link
              href="/protected/projects/new"
              className="inline-flex items-center gap-2 rounded-[3px] border border-grass bg-grass px-5 py-3 text-xs font-bold text-gallifrey hover:bg-grass-mid"
            >
              Go to New Project <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const existingInProgress = await findInProgressSponsorshipForUser(
    session.user.id,
    selectedProgram.id,
  );

  if (existingInProgress) {
    const savedDate = new Date(existingInProgress.createdAt);
    const formattedDate = Number.isNaN(savedDate.getTime())
      ? existingInProgress.createdAt
      : displayDateFormatter.format(savedDate);

    return (
      <main className="mx-auto max-w-150 py-14">
        <section className="rounded-xl border border-courgette bg-gallifrey p-8">
          <span className="inline-flex items-center rounded-full border border-courgette bg-cucumber px-3 py-1 text-[10px] font-bold tracking-[0.14em] text-grass-dark uppercase">
            In Progress
          </span>
          <h1 className="mt-4 text-3xl leading-[1.12] font-bold tracking-[-0.04em] text-body">
            You already have a Sponsorship Form in progress
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-grey-ink">
            Please finish and submit your current sponsorship form for{" "}
            <strong className="font-semibold text-body">{selectedProgram.name}</strong> before
            starting a new one.
          </p>

          <dl className="mt-6 grid gap-3 rounded-lg border border-grey-mid bg-grey-light/60 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[10px] font-bold tracking-[0.12em] text-grey-ink uppercase">
                Project Name
              </dt>
              <dd className="mt-1 font-semibold text-body">{existingInProgress.title}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold tracking-[0.12em] text-grey-ink uppercase">
                Program · First saved
              </dt>
              <dd className="mt-1 font-medium text-body">
                {existingInProgress.programName} · {formattedDate}
              </dd>
            </div>
          </dl>

          <div className="mt-7 flex flex-wrap items-center gap-5">
            <Link
              href={`/protected/projects/${existingInProgress.id}`}
              className="inline-flex items-center gap-2 rounded-[3px] border border-grass bg-grass px-5 py-3 text-xs font-bold text-gallifrey transition-colors hover:bg-grass-mid"
            >
              Resume Form <span aria-hidden="true">→</span>
            </Link>
            <Link
              href="/protected"
              className="text-xs font-semibold text-grey-ink underline underline-offset-2 hover:text-body"
            >
              Back to Dashboard
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="pb-16">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-courgette bg-cucumber px-4 py-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.14em] text-grass-dark uppercase">
            Program · Sponsorship request
          </p>
          <p className="text-sm font-semibold text-body">{selectedProgram.name}</p>
        </div>
        <Link
          href="/protected/projects/new"
          className="text-xs font-semibold text-grass underline underline-offset-2 hover:text-grass-dark"
        >
          Back to selection
        </Link>
      </div>
      <SponsorshipForm programId={selectedProgram.id} programName={selectedProgram.name} />
    </main>
  );
}
