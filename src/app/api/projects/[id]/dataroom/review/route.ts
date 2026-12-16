import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import {
  canReviewerSubmitReview,
  getActiveReviewFiles,
  type AdditionalFileRequestDraft,
  type DataroomStatus,
  type FileReviewDecision,
} from "@/lib/dataroom";
import { sendDataroomApprovedEmail, sendDataroomRejectedEmail } from "@/lib/dataroom-email";
import {
  getDataroomState,
  getProjectDataroomMeta,
  isDataroomReviewer,
} from "@/lib/dataroom-server";
import { pool } from "@/lib/db";
import { isUuid } from "@/lib/project-validation";

export const runtime = "nodejs";

type RawDecision = {
  fileId?: unknown;
  status?: unknown;
  reviewNote?: unknown;
  replacementRequired?: unknown;
};

type RawFileRequest = {
  title?: unknown;
  reason?: unknown;
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to review the Dataroom." }, { status: 401 });
  }

  const canReview = await isDataroomReviewer(session.user);
  if (!canReview) {
    return Response.json(
      { ok: false, error: "Only authorized reviewers can submit Dataroom reviews." },
      { status: 403 },
    );
  }

  const { id: projectId } = await context.params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  let rawBody: {
    decisions?: unknown;
    newFileRequests?: unknown;
    generalNote?: unknown;
  };
  try {
    rawBody = (await request.json()) as typeof rawBody;
  } catch {
    return Response.json({ ok: false, error: "Invalid review payload." }, { status: 400 });
  }

  if (!rawBody || !Array.isArray(rawBody.decisions)) {
    return Response.json({ ok: false, error: "Decisions list is required." }, { status: 400 });
  }

  const rawDecisions = rawBody.decisions as RawDecision[];
  const rawNewRequests = Array.isArray(rawBody.newFileRequests)
    ? (rawBody.newFileRequests as RawFileRequest[])
    : [];
  const generalNote =
    typeof rawBody.generalNote === "string" && rawBody.generalNote.trim().length > 0
      ? rawBody.generalNote.trim()
      : null;

  const normalizedRequests: AdditionalFileRequestDraft[] = [];
  for (let i = 0; i < rawNewRequests.length; i++) {
    const req = rawNewRequests[i];
    if (!req || typeof req.title !== "string" || typeof req.reason !== "string") {
      return Response.json(
        { ok: false, error: "Each additional file request must include a title and reason." },
        { status: 400 },
      );
    }
    normalizedRequests.push({
      id: `req-${i}`,
      title: req.title.trim(),
      reason: req.reason.trim(),
    });
  }

  const client = await pool.connect();
  let inTransaction = false;

  try {
    const project = await getProjectDataroomMeta(projectId, client);
    if (!project) {
      return Response.json({ ok: false, error: "Project not found." }, { status: 404 });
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
    if (!dataroomRow || dataroomRow.status !== "in_review") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        { ok: false, error: "This Dataroom is not currently awaiting review." },
        { status: 409 },
      );
    }

    const currentState = await getDataroomState(projectId, project.displayLabel, client);
    const activeFiles = getActiveReviewFiles(currentState.files, currentState.currentRound);
    const activeFileIds = new Set(activeFiles.map((file) => file.id));

    const decisionMap: Record<string, FileReviewDecision> = {};
    for (const entry of rawDecisions) {
      if (
        !entry ||
        typeof entry.fileId !== "string" ||
        !activeFileIds.has(entry.fileId) ||
        (entry.status !== "approved" && entry.status !== "rejected")
      ) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return Response.json(
          { ok: false, error: "Invalid file review decision." },
          { status: 400 },
        );
      }

      decisionMap[entry.fileId] = {
        status: entry.status,
        reviewNote: typeof entry.reviewNote === "string" ? entry.reviewNote.trim() : "",
        replacementRequired:
          entry.status === "approved" ? true : entry.replacementRequired !== false,
      };
    }

    if (!canReviewerSubmitReview(activeFiles, decisionMap, normalizedRequests)) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        {
          ok: false,
          error:
            "Every active file must be approved or rejected (with a written explanation on every rejection), and any requested files must include both title and reason.",
        },
        { status: 400 },
      );
    }

    const rejectedSummary: Array<{
      fileName: string;
      reviewNote: string;
      replacementRequired: boolean;
    }> = [];
    let approvedCount = 0;

    for (const file of activeFiles) {
      if (file.lockedApproved) {
        approvedCount += 1;
        continue;
      }

      const decision = decisionMap[file.id];
      const isApproved = decision.status === "approved";

      if (isApproved) {
        approvedCount += 1;
      } else {
        rejectedSummary.push({
          fileName: file.fileName,
          reviewNote: decision.reviewNote,
          replacementRequired: decision.replacementRequired,
        });
      }

      await client.query(
        `update public.dataroom_files
         set review_status = $1,
             review_note = $2,
             replacement_required = $3,
             locked_approved = $4,
             reviewed_by = $5,
             reviewed_at = now()
         where id = $6
           and project_id = $7
           and locked_approved = false`,
        [
          decision.status,
          isApproved ? null : decision.reviewNote,
          decision.replacementRequired,
          isApproved,
          session.user.id,
          file.id,
          projectId,
        ],
      );
    }

    for (const req of normalizedRequests) {
      await client.query(
        `insert into public.dataroom_file_requests (
           project_id,
           round,
           title,
           reason,
           created_by
         )
         values ($1, $2, $3, $4, $5)`,
        [projectId, currentState.currentRound, req.title, req.reason, session.user.id],
      );
    }

    const hasRejections = rejectedSummary.length > 0 || normalizedRequests.length > 0;
    const reviewedRound = currentState.currentRound;

    if (hasRejections) {
      await client.query(
        `update public.project_datarooms
         set status = 'needs_revision',
             current_round = current_round + 1,
             reviewed_at = now(),
             reviewed_by = $1,
             reviewer_general_note = $2,
             applicant_additional_files_note = null
         where project_id = $3`,
        [session.user.id, generalNote, projectId],
      );

      const reqPart =
        normalizedRequests.length > 0
          ? `, ${normalizedRequests.length} additional ${normalizedRequests.length === 1 ? "file" : "files"} requested`
          : "";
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
         values ($1, $2, 'review_rejected', $3, $4, $5, $6::jsonb)`,
        [
          projectId,
          reviewedRound,
          session.user.id,
          `Round ${reviewedRound} reviewed: ${approvedCount} approved (locked), ${rejectedSummary.length} rejected${reqPart}`,
          "Automated rejection feedback email queued for Applicant with re-submission link.",
          JSON.stringify({
            approvedCount,
            rejectedCount: rejectedSummary.length,
            requestedCount: normalizedRequests.length,
          }),
        ],
      );
    } else {
      await client.query(
        `update public.project_datarooms
         set status = 'approved',
             reviewed_at = now(),
             reviewed_by = $1,
             reviewer_general_note = $2
         where project_id = $3`,
        [session.user.id, generalNote, projectId],
      );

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
         values ($1, $2, 'review_approved', $3, $4, $5, $6::jsonb)`,
        [
          projectId,
          reviewedRound,
          session.user.id,
          `Dataroom approved in Round ${reviewedRound} — all uploads permanently locked`,
          "Automated approval email queued for Applicant.",
          JSON.stringify({ approvedCount }),
        ],
      );
    }

    await client.query("COMMIT");
    inTransaction = false;

    const updatedState = await getDataroomState(projectId, project.displayLabel, client);
    const projectReference = project.referenceCode ?? project.displayLabel;

    if (hasRejections) {
      sendDataroomRejectedEmail({
        to: project.applicantEmail,
        projectId,
        projectTitle: project.title,
        projectReference,
        round: reviewedRound,
        rejectedFiles: rejectedSummary,
        requestedFiles: normalizedRequests.map(({ title, reason }) => ({ title, reason })),
        generalNote,
      });
    } else {
      sendDataroomApprovedEmail({
        to: project.applicantEmail,
        projectId,
        projectTitle: project.title,
        projectReference,
        round: reviewedRound,
        generalNote,
      });
    }

    return Response.json({ ok: true, dataroom: updatedState });
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch(() => {});
    }
    console.error("Failed to submit Dataroom review:", error);
    return Response.json({ ok: false, error: "Could not save Dataroom review." }, { status: 500 });
  } finally {
    client.release();
  }
}
