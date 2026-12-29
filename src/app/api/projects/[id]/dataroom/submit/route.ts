import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { canApplicantSubmitDataroom, type DataroomStatus } from "@/lib/dataroom";
import { getDataroomReviewerRecipient, sendDataroomSubmittedEmail } from "@/lib/dataroom-email";
import {
  canUploadToProjectDataroom,
  getDataroomState,
  getProjectDataroomMeta,
} from "@/lib/dataroom-server";
import { pool } from "@/lib/db";
import { isUuid } from "@/lib/project-validation";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to submit the Dataroom." }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  let additionalFilesNote: string | null = null;
  try {
    const body = (await request.json().catch(() => ({}))) as { additionalFilesNote?: unknown };
    if (typeof body?.additionalFilesNote === "string" && body.additionalFilesNote.trim()) {
      additionalFilesNote = body.additionalFilesNote.trim();
    }
  } catch {
    additionalFilesNote = null;
  }

  const client = await pool.connect();
  let inTransaction = false;

  try {
    const project = await getProjectDataroomMeta(projectId, client);
    if (!project) {
      return Response.json({ ok: false, error: "Project not found." }, { status: 404 });
    }

    const canUpload = await canUploadToProjectDataroom(session.user, project);
    if (!canUpload) {
      return Response.json(
        { ok: false, error: "You do not have permission to submit this project's Dataroom." },
        { status: 403 },
      );
    }

    await client.query("BEGIN");
    inTransaction = true;

    const lockedResult = await client.query<{
      status: DataroomStatus;
      current_round: number;
    }>(
      `select status, current_round
       from public.project_datarooms
       where project_id = $1
       for update`,
      [projectId],
    );

    const dataroomRow = lockedResult.rows[0];
    if (!dataroomRow) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        { ok: false, error: "Upload at least one file before submitting for review." },
        { status: 400 },
      );
    }

    if (dataroomRow.status === "approved") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        { ok: false, error: "This project's Dataroom is already approved and locked." },
        { status: 403 },
      );
    }
    if (dataroomRow.status === "in_review") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        { ok: false, error: "This project's Dataroom is already under review." },
        { status: 409 },
      );
    }

    const currentState = await getDataroomState(projectId, project.displayLabel, client);
    const canSubmit = canApplicantSubmitDataroom(
      currentState.status,
      currentState.files,
      currentState.fileRequests,
      currentState.currentRound,
    );

    if (!canSubmit) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        {
          ok: false,
          error:
            currentState.status === "needs_revision"
              ? "Upload all required replacement files and requested documents before re-submitting."
              : "Upload at least one file before submitting for review.",
        },
        { status: 400 },
      );
    }

    const isResubmission = currentState.status === "needs_revision";
    const roundFilesCount = currentState.files.filter(
      (file) => file.round === currentState.currentRound && !file.supersededBy,
    ).length;
    const noteToStore = isResubmission ? additionalFilesNote : null;

    await client.query(
      `update public.project_datarooms
       set status = 'in_review',
           submitted_at = now(),
           submitted_by = $1,
           applicant_additional_files_note = $2
       where project_id = $3`,
      [session.user.id, noteToStore, projectId],
    );

    const reviewerRecipient = getDataroomReviewerRecipient();
    const summary = isResubmission
      ? `Re-uploaded ${roundFilesCount} ${roundFilesCount === 1 ? "file" : "files"} and submitted Round ${currentState.currentRound} for review`
      : `Submitted Round ${currentState.currentRound} Dataroom (${roundFilesCount} ${roundFilesCount === 1 ? "file" : "files"}) for review`;

    await client.query(
      `insert into public.dataroom_audit_events (
         project_id,
         round,
         event_type,
         actor_id,
         summary,
         detail,
         metadata
       )
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        projectId,
        currentState.currentRound,
        isResubmission ? "resubmitted_for_review" : "submitted_for_review",
        session.user.id,
        summary,
        `Automated notification queued for ${reviewerRecipient}`,
        JSON.stringify({
          fileCount: roundFilesCount,
          hasAdditionalFilesNote: Boolean(noteToStore),
        }),
      ],
    );

    await client.query("COMMIT");
    inTransaction = false;

    const updatedState = await getDataroomState(projectId, project.displayLabel, client);

    sendDataroomSubmittedEmail({
      projectId,
      projectTitle: project.title,
      projectReference: project.referenceCode ?? project.displayLabel,
      round: updatedState.currentRound,
      fileCount: roundFilesCount,
      isResubmission,
      additionalFilesNote: noteToStore,
      driveFolderUrl: updatedState.driveFolderUrl,
    });

    return Response.json({ ok: true, dataroom: updatedState });
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch(() => {});
    }
    console.error("Failed to submit Dataroom:", error);
    return Response.json(
      { ok: false, error: "Could not submit Dataroom for review." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
