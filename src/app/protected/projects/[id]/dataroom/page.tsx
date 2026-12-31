import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  canAccessProjectDataroom,
  canUploadToProjectDataroom,
  getDataroomState,
  getProjectDataroomMeta,
  isDataroomReviewer,
} from "@/lib/dataroom-server";
import { pool } from "@/lib/db";
import { isAdminUser, isProgramManagerUser } from "@/lib/roles";
import { DataroomApplicantView } from "../dataroom-applicant/dataroom-applicant-view";
import { DataroomReviewerView } from "../dataroom-reviewer/dataroom-reviewer-view";

export default async function ProjectDataroomPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/login");
  }

  const [{ id }, { view }] = await Promise.all([params, searchParams]);
  const client = await pool.connect();

  try {
    const project = await getProjectDataroomMeta(id, client);
    if (!project) {
      notFound();
    }

    const canAccess = await canAccessProjectDataroom(session.user, project);
    if (!canAccess) {
      return (
        <main className="mx-auto w-full max-w-180 py-12">
          <section className="rounded-xl border border-grey-mid bg-gallifrey p-7">
            <p className="text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
              Access restricted
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-[-0.03em]">
              You do not have access to this project&apos;s Dataroom.
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-grey-ink">
              Only authorized reviewers, the assigned program manager, and the project applicant can
              view this Dataroom.
            </p>
          </section>
        </main>
      );
    }

    const [initialData, canReview, canUpload] = await Promise.all([
      getDataroomState(project.id, project.displayLabel, client),
      isDataroomReviewer(session.user),
      canUploadToProjectDataroom(session.user, project),
    ]);

    const isAdmin = isAdminUser(session.user);
    const isOwner = session.user.id === project.createdBy;
    const isProgramManager =
      isProgramManagerUser(session.user) && project.programManagerIds.includes(session.user.id);
    const showProjectLink = isAdmin || isOwner || isProgramManager;
    const canSwitchView = canReview && canUpload;

    const projectMeta = {
      title: project.title,
      reference: project.referenceCode ?? `PRJ-${project.id.slice(0, 8).toUpperCase()}`,
      displayLabel: project.displayLabel,
    };

    let renderMode: "applicant" | "reviewer";
    if (view === "applicant" && canUpload) {
      renderMode = "applicant";
    } else if (view === "reviewer" && canReview) {
      renderMode = "reviewer";
    } else if (canReview && canUpload) {
      // Users with both upload & review permissions (e.g. admins or E-ducare PMs who
      // created the project) see the uploader while in draft/revision and the checklist
      // once submitted or approved.
      renderMode =
        initialData.status === "draft" || initialData.status === "needs_revision"
          ? "applicant"
          : "reviewer";
    } else if (canReview) {
      renderMode = "reviewer";
    } else {
      renderMode = "applicant";
    }

    if (renderMode === "reviewer") {
      return (
        <DataroomReviewerView
          projectId={project.id}
          projectMeta={projectMeta}
          initialData={initialData}
          canSwitchView={canSwitchView}
          showProjectLink={showProjectLink}
        />
      );
    }

    return (
      <DataroomApplicantView
        projectId={project.id}
        projectMeta={projectMeta}
        initialData={initialData}
        canSwitchView={canSwitchView}
        showProjectLink={showProjectLink}
      />
    );
  } finally {
    client.release();
  }
}
