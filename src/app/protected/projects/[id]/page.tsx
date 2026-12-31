import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  NARRATIVE_FIELD_KEYS,
  NARRATIVE_FIELD_LABELS,
  REVIEW_FIELD_KEYS,
  SPONSORSHIP_HEADER_FIELD_KEYS,
  type SponsorshipHeaderFieldKey,
} from "@/lib/project-validation";
import { getProjectWithDetails } from "@/lib/projects";
import { isAdminUser, isProgramManagerUser } from "@/lib/roles";
import { InfrastructureForm } from "../new/infrastructure-form";
import { SponsorshipForm } from "../new/sponsorship-form";
import { ApplicantRevisionView } from "./feedback-infrastructure-applicant/applicant-revision-view";
import type { ReviewDecision } from "./feedback-infrastructure-reviewer/feedback-data";
import {
  ReviewerFeedbackView,
  type FeedbackSubmissionMeta,
  type NarrativeFieldItem,
} from "./feedback-infrastructure-reviewer/reviewer-feedback-view";
import { SponsorshipReadOnlyView } from "./sponsorship-readonly-view";
import { SponsorshipRevisionView } from "./feedback-sponsorship-applicant/sponsorship-revision-view";
import { SponsorshipReviewerView } from "./feedback-sponsorship-reviewer/sponsorship-reviewer-view";

const displayDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function formatSubmittedDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  return Number.isNaN(date.getTime()) ? isoTimestamp : displayDateFormatter.format(date);
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/login");
  }

  const { id } = await params;
  const project = await getProjectWithDetails(id);
  if (!project) {
    notFound();
  }

  const admin = isAdminUser(session.user);
  const isOwner = session.user.id === project.createdBy;
  const isProgramManager =
    isProgramManagerUser(session.user) && project.programManagerIds.includes(session.user.id);

  if (!admin && !isOwner && !isProgramManager) {
    return (
      <main className="mx-auto w-full max-w-180 py-12">
        <section className="rounded-xl border border-grey-mid bg-gallifrey p-7">
          <p className="text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            Access restricted
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.03em]">
            You do not have access to this project.
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-grey-ink">
            Only administrators, the assigned program manager, and the project applicant can view
            this request.
          </p>
        </section>
      </main>
    );
  }

  // Resume any saved in_progress form directly at /protected/projects/[id]
  if (project.status === "in_progress") {
    if (project.projectType === "sponsorship") {
      return (
        <main className="pb-16">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-courgette bg-cucumber px-4 py-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.14em] text-grass-dark uppercase">
                Program · Sponsorship request · In Progress
              </p>
              <p className="text-sm font-semibold text-body">{project.programName}</p>
            </div>
            <Link
              href="/protected"
              className="text-xs font-semibold text-grass underline underline-offset-2 hover:text-grass-dark"
            >
              Back to Dashboard
            </Link>
          </div>
          <SponsorshipForm
            programId={project.programId}
            programName={project.programName}
            initialData={{
              projectId: project.id,
              programId: project.programId,
              programName: project.programName,
              title: project.title,
              location: project.location,
              currency: project.currency,
              projectDurationMonths: project.sponsorship?.projectDurationMonths ?? 12,
              situation: project.sponsorship?.situation ?? "",
              risk: project.sponsorship?.risk ?? "",
              goal: project.sponsorship?.goal ?? "",
              mission: project.sponsorship?.mission ?? "",
              change: project.sponsorship?.change ?? "",
              sustainability: project.sponsorship?.sustainability ?? "",
              students: project.sponsorshipStudents,
            }}
          />
        </main>
      );
    }

    if (project.projectType === "infrastructure") {
      return (
        <main className="pb-16">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-courgette bg-cucumber px-4 py-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.14em] text-grass-dark uppercase">
                Program · Infrastructure request · In Progress
              </p>
              <p className="text-sm font-semibold text-body">{project.programName}</p>
            </div>
            <Link
              href="/protected"
              className="text-xs font-semibold text-grass underline underline-offset-2 hover:text-grass-dark"
            >
              Back to Dashboard
            </Link>
          </div>
          <InfrastructureForm
            programId={project.programId}
            role="applicant"
            isReviewing={false}
            initialData={{
              projectId: project.id,
              title: project.title,
              location: project.location,
              currency: project.currency,
              situation: project.infrastructure?.situation ?? "",
              risk: project.infrastructure?.risk ?? "",
              goal: project.infrastructure?.goal ?? "",
              mission: project.infrastructure?.mission ?? "",
              change: project.infrastructure?.change ?? "",
              sustainability: project.infrastructure?.sustainability ?? "",
              fundsNeededBy: project.infrastructure?.fundsNeededBy ?? "",
              additionalInfo: project.infrastructure?.additionalInfo ?? "",
              beneficiaries: project.beneficiaries,
              costs: project.costs,
            }}
          />
        </main>
      );
    }
  }

  if (project.projectType === "sponsorship") {
    const sponsorshipMeta = {
      title: project.title,
      reference: project.referenceCode ?? `PRJ-${project.id.slice(0, 8).toUpperCase()}`,
      applicant: project.applicantName || project.applicantEmail,
      location: project.location,
      programName: project.programName,
      submittedOn: formatSubmittedDate(project.submittedAt ?? project.createdAt),
      currentRound: project.currentRound,
      currency: project.currency,
      projectDurationMonths: project.sponsorship?.projectDurationMonths ?? null,
      situation: project.sponsorship?.situation ?? "",
      risk: project.sponsorship?.risk ?? "",
      goal: project.sponsorship?.goal ?? "",
      mission: project.sponsorship?.mission ?? "",
      change: project.sponsorship?.change ?? "",
      sustainability: project.sponsorship?.sustainability ?? "",
    };

    // Owner revising flagged sponsorship header fields and student rows
    if (isOwner && project.status === "needs_revision") {
      const headerFeedback: Partial<Record<SponsorshipHeaderFieldKey, string>> = {};
      for (const item of project.latestReview?.sponsorshipHeaderItems ?? []) {
        if (item.status === "changes_requested") {
          headerFeedback[item.fieldKey] = item.feedback;
        }
      }
      const studentFeedback: Record<string, string> = {};
      for (const item of project.latestReview?.sponsorshipStudentItems ?? []) {
        if (item.status === "changes_requested") {
          studentFeedback[item.studentId] = item.feedback;
        }
      }

      return (
        <SponsorshipRevisionView
          projectId={project.id}
          meta={sponsorshipMeta}
          students={project.sponsorshipStudents}
          headerFeedback={headerFeedback}
          studentFeedback={studentFeedback}
        />
      );
    }

    // Admin reviewing a submitted sponsorship project (restores saved in_progress draft or locks prior-round approvals)
    if (admin && project.status === "submitted") {
      const hasCurrentDraft =
        project.latestReview !== null &&
        project.latestReview.roundNumber === project.currentRound &&
        project.latestReview.outcome === "in_progress";

      const isPriorRound =
        !hasCurrentDraft &&
        project.latestReview !== null &&
        project.latestReview.roundNumber < project.currentRound;

      const currentHeaderMap = new Map(
        (hasCurrentDraft && project.latestReview
          ? project.latestReview.sponsorshipHeaderItems
          : []
        ).map((item) => [item.fieldKey, item]),
      );
      const currentStudentMap = new Map(
        (hasCurrentDraft && project.latestReview
          ? project.latestReview.sponsorshipStudentItems
          : []
        ).map((item) => [item.studentId, item]),
      );
      const priorHeaderMap = new Map(
        (isPriorRound && project.latestReview
          ? project.latestReview.sponsorshipHeaderItems
          : []
        ).map((item) => [item.fieldKey, item]),
      );
      const priorStudentMap = new Map(
        (isPriorRound && project.latestReview
          ? project.latestReview.sponsorshipStudentItems
          : []
        ).map((item) => [item.studentId, item]),
      );

      const initialHeaderDecisions = {} as Record<SponsorshipHeaderFieldKey, ReviewDecision>;
      for (const key of SPONSORSHIP_HEADER_FIELD_KEYS) {
        if (hasCurrentDraft) {
          const item = currentHeaderMap.get(key);
          initialHeaderDecisions[key] = item
            ? { status: item.status, feedback: item.feedback, locked: item.isLocked }
            : { status: "pending", feedback: "", locked: false };
        } else {
          const prior = priorHeaderMap.get(key);
          initialHeaderDecisions[key] =
            prior?.status === "approved"
              ? { status: "approved", feedback: "", locked: true }
              : { status: "pending", feedback: "", locked: false };
        }
      }

      const initialStudentDecisions: Record<string, ReviewDecision> = {};
      for (const student of project.sponsorshipStudents) {
        if (hasCurrentDraft) {
          const item = currentStudentMap.get(student.id);
          initialStudentDecisions[student.id] = item
            ? { status: item.status, feedback: item.feedback, locked: item.isLocked }
            : { status: "pending", feedback: "", locked: false };
        } else {
          const prior = priorStudentMap.get(student.id);
          initialStudentDecisions[student.id] =
            prior?.status === "approved"
              ? { status: "approved", feedback: "", locked: true }
              : { status: "pending", feedback: "", locked: false };
        }
      }

      return (
        <SponsorshipReviewerView
          projectId={project.id}
          meta={sponsorshipMeta}
          students={project.sponsorshipStudents}
          initialHeaderDecisions={initialHeaderDecisions}
          initialStudentDecisions={initialStudentDecisions}
        />
      );
    }

    return (
      <SponsorshipReadOnlyView project={project} showDataroomLink={project.status === "approved"} />
    );
  }

  if (project.projectType !== "infrastructure" || !project.infrastructure) {
    return (
      <main className="mx-auto w-full max-w-180 py-12">
        <section className="rounded-xl border border-grey-mid bg-gallifrey p-7">
          <p className="text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            {project.programName} · {project.projectType}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.03em]">{project.title}</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-grey-ink">
            Detailed review forms are currently available for infrastructure requests only.
          </p>
          <div className="mt-5">
            <Link
              href={`/protected/projects/${project.id}/dataroom`}
              className="inline-flex items-center gap-2 rounded-[7px] border border-grass bg-grass px-4 py-2 text-xs font-semibold text-gallifrey transition-colors hover:bg-grass-mid"
            >
              Open Project Dataroom →
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const dataroomNavBar =
    project.status === "approved" ? (
      <div className="mx-auto mt-4 flex w-full max-w-[1000px] items-center justify-between gap-3 rounded-[10px] border border-grey-mid bg-gallifrey px-5 py-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.12em] text-grey-ink uppercase">
            Project Dataroom
          </p>
          <p className="mt-0.5 text-xs text-grey-ink">
            Upload, review, and track versioned project documentation in Google Drive.
          </p>
        </div>
        <Link
          href={`/protected/projects/${project.id}/dataroom`}
          className="inline-flex shrink-0 items-center gap-2 rounded-[7px] border border-grass bg-grass px-3.5 py-2 text-xs font-semibold text-gallifrey transition-colors hover:bg-grass-mid"
        >
          Open Dataroom →
        </Link>
      </div>
    ) : null;

  const submission: FeedbackSubmissionMeta = {
    projectName: project.title,
    reference: project.referenceCode ?? `PRJ-${project.id.slice(0, 8).toUpperCase()}`,
    applicant: project.applicantName || project.applicantEmail,
    location: project.location,
    programName: project.programName,
    submittedOn: formatSubmittedDate(project.createdAt),
    currentRound: project.currentRound,
    currency: project.currency,
    fundsNeededBy: project.infrastructure.fundsNeededBy,
    additionalInfo: project.infrastructure.additionalInfo,
  };

  const infra = project.infrastructure;
  const narrativeFields: NarrativeFieldItem[] = NARRATIVE_FIELD_KEYS.map((key) => ({
    key,
    label: NARRATIVE_FIELD_LABELS[key],
    value: infra[key],
    rows: key === "mission" || key === "sustainability" ? 4 : 3,
  }));

  // Project owner revising requested sections
  if (isOwner && project.status === "needs_revision") {
    const reviewerFeedback: Record<string, string> = {};
    for (const item of project.latestReview?.items ?? []) {
      if (item.status === "changes_requested") {
        reviewerFeedback[item.fieldKey] = item.feedback;
      }
    }

    return (
      <>
        {dataroomNavBar}
        <ApplicantRevisionView
          projectId={project.id}
          submission={submission}
          narrativeFields={narrativeFields}
          beneficiaries={project.beneficiaries}
          costs={project.costs}
          reviewerFeedback={reviewerFeedback}
        />
      </>
    );
  }

  // Admin reviewing a submitted project (Round 1 or subsequent resubmission round)
  if (admin && project.status === "submitted") {
    const hasCurrentDraftReview =
      project.latestReview !== null &&
      project.latestReview.roundNumber === project.currentRound &&
      project.latestReview.outcome === "in_progress";

    const currentDraftItemsByKey = new Map(
      (hasCurrentDraftReview && project.latestReview ? project.latestReview.items : []).map(
        (item) => [item.fieldKey, item],
      ),
    );

    const priorItemsByKey = new Map(
      (!hasCurrentDraftReview &&
      project.latestReview &&
      project.latestReview.roundNumber < project.currentRound
        ? project.latestReview.items
        : []
      ).map((item) => [item.fieldKey, item]),
    );

    const initialDecisions: Record<string, ReviewDecision> = {};
    for (const key of REVIEW_FIELD_KEYS) {
      if (hasCurrentDraftReview) {
        const savedItem = currentDraftItemsByKey.get(key);
        initialDecisions[key] = savedItem
          ? {
              status: savedItem.status,
              feedback: savedItem.feedback,
              locked: savedItem.isLocked,
            }
          : { status: "pending", feedback: "", locked: false };
      } else {
        const priorItem = priorItemsByKey.get(key);
        if (priorItem?.status === "approved") {
          initialDecisions[key] = {
            status: "approved",
            feedback: "",
            locked: true,
          };
        } else {
          initialDecisions[key] = {
            status: "pending",
            feedback: "",
            locked: false,
          };
        }
      }
    }

    return (
      <>
        {dataroomNavBar}
        <ReviewerFeedbackView
          projectId={project.id}
          submission={submission}
          narrativeFields={narrativeFields}
          beneficiaries={project.beneficiaries}
          costs={project.costs}
          initialDecisions={initialDecisions}
        />
      </>
    );
  }

  // Read-only view for approved projects, owners awaiting review, or admins awaiting revision
  const existingItemsByKey = new Map(
    (project.latestReview?.items ?? []).map((item) => [item.fieldKey, item]),
  );
  const readOnlyDecisions: Record<string, ReviewDecision> = {};
  for (const key of REVIEW_FIELD_KEYS) {
    const item = existingItemsByKey.get(key);
    readOnlyDecisions[key] = item
      ? {
          status: item.status,
          feedback: item.feedback,
          locked: item.isLocked || project.status === "approved",
        }
      : { status: "pending", feedback: "", locked: false };
  }

  const statusBanner =
    project.status === "approved"
      ? {
          badge: "Approved",
          message: `This project request was approved in Round ${project.currentRound}. All sections are finalized.`,
          tone: "success" as const,
        }
      : project.status === "needs_revision"
        ? {
            badge: `Round ${project.currentRound} · Needs revision`,
            message:
              "Revision feedback has been sent. Waiting for the project applicant to submit updated sections.",
            tone: "warning" as const,
          }
        : {
            badge: `Round ${project.currentRound} · Submitted`,
            message:
              "Your project request has been submitted and is currently awaiting reviewer feedback.",
            tone: "neutral" as const,
          };

  return (
    <>
      {dataroomNavBar}
      <ReviewerFeedbackView
        projectId={project.id}
        submission={submission}
        narrativeFields={narrativeFields}
        beneficiaries={project.beneficiaries}
        costs={project.costs}
        initialDecisions={readOnlyDecisions}
        readOnly
        statusBanner={statusBanner}
      />
    </>
  );
}
