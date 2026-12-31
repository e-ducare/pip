import "server-only";

import type { Client } from "pg";
import {
  formatDriveFolderLabel,
  getProjectDisplayLabel,
  isReviewerEmail,
  type DataroomAuditEvent,
  type DataroomFileRecord,
  type DataroomFileRequest,
  type DataroomStatePayload,
  type DataroomStatus,
  type FileReviewStatus,
} from "./dataroom";
import { pool } from "./db";
import { buildDriveFolderUrl } from "./google-drive";
import { isUuid } from "./project-validation";
import { hasDataroomReviewerRole, isAdminUser, isProgramManagerUser } from "./roles";

export type SessionUserLike = {
  id: string;
  email: string;
  name?: string | null;
  role?: string | null;
};

export type ProjectDataroomMeta = {
  id: string;
  programId: string;
  programName: string;
  programManagerIds: string[];
  createdBy: string;
  applicantName: string;
  applicantEmail: string;
  title: string;
  referenceCode: string | null;
  displayLabel: string;
};

const timestampFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatTimestamp(value: Date | string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : timestampFormatter.format(date);
}

export async function isDataroomReviewer(user: SessionUserLike): Promise<boolean> {
  // Admins and the Board. The Legal & Finance Director has no role yet (#33).
  if (hasDataroomReviewerRole(user)) return true;
  return isReviewerEmail(user.email, process.env.DATAROOM_REVIEWER_EMAIL);
}

export async function canUploadToProjectDataroom(
  user: SessionUserLike,
  project: Pick<ProjectDataroomMeta, "createdBy" | "programManagerIds">,
): Promise<boolean> {
  if (isAdminUser(user) || user.id === project.createdBy) {
    return true;
  }
  return isProgramManagerUser(user) && project.programManagerIds.includes(user.id);
}

export async function canAccessProjectDataroom(
  user: SessionUserLike,
  project: Pick<ProjectDataroomMeta, "createdBy" | "programManagerIds">,
): Promise<boolean> {
  if (user.id === project.createdBy) {
    return true;
  }
  if (isProgramManagerUser(user) && project.programManagerIds.includes(user.id)) {
    return true;
  }
  return isDataroomReviewer(user);
}

export async function getProjectDataroomMeta(
  projectId: string,
  existingClient?: Client,
): Promise<ProjectDataroomMeta | null> {
  if (!isUuid(projectId)) return null;

  const client = existingClient ?? (await pool.connect());
  try {
    const result = await client.query<{
      id: string;
      program_id: string;
      program_name: string;
      program_manager_ids: string[];
      created_by: string;
      applicant_name: string;
      applicant_email: string;
      title: string;
      reference_code: string | null;
    }>(
      `select
         p.id,
         p.program_id,
         pr.name as program_name,
         array(
           select pm.user_id from public.program_managers pm where pm.program_id = pr.id
         ) as program_manager_ids,
         p.created_by,
         u."name" as applicant_name,
         u."email" as applicant_email,
         p.title,
         p.reference_code
       from public.projects p
       join public.programs pr on pr.id = p.program_id
       join public."user" u on u."id" = p.created_by
       where p.id = $1`,
      [projectId],
    );

    const row = result.rows[0];
    if (!row) return null;

    return {
      id: row.id,
      programId: row.program_id,
      programName: row.program_name,
      programManagerIds: row.program_manager_ids,
      createdBy: row.created_by,
      applicantName: row.applicant_name,
      applicantEmail: row.applicant_email,
      title: row.title,
      referenceCode: row.reference_code,
      displayLabel: getProjectDisplayLabel({
        id: row.id,
        referenceCode: row.reference_code,
        title: row.title,
      }),
    };
  } finally {
    if (!existingClient) {
      (client as Client & { release?: () => void }).release?.();
    }
  }
}

export async function getDataroomState(
  projectId: string,
  projectLabel: string,
  existingClient?: Client,
): Promise<DataroomStatePayload> {
  const client = existingClient ?? (await pool.connect());
  try {
    const [dataroomResult, filesResult, requestsResult, eventsResult] = await Promise.all([
      client.query<{
        status: DataroomStatus;
        current_round: number;
        drive_project_folder_id: string | null;
        drive_docs_folder_id: string | null;
        reviewer_general_note: string | null;
        applicant_additional_files_note: string | null;
      }>(
        `select
           status,
           current_round,
           drive_project_folder_id,
           drive_docs_folder_id,
           reviewer_general_note,
           applicant_additional_files_note
         from public.project_datarooms
         where project_id = $1`,
        [projectId],
      ),
      client.query<{
        id: string;
        round: number;
        drive_file_id: string;
        drive_folder_id: string;
        drive_web_view_link: string | null;
        file_name: string;
        mime_type: string;
        file_size: string | number;
        replaces_file_id: string | null;
        fulfills_request_id: string | null;
        superseded_by: string | null;
        uploaded_at: Date | string;
        review_status: FileReviewStatus;
        review_note: string | null;
        replacement_required: boolean;
        locked_approved: boolean;
      }>(
        `select
           id,
           round,
           drive_file_id,
           drive_folder_id,
           drive_web_view_link,
           file_name,
           mime_type,
           file_size,
           replaces_file_id,
           fulfills_request_id,
           superseded_by,
           uploaded_at,
           review_status,
           review_note,
           replacement_required,
           locked_approved
         from public.dataroom_files
         where project_id = $1
         order by round asc, uploaded_at asc, id asc`,
        [projectId],
      ),
      client.query<{
        id: string;
        round: number;
        title: string;
        reason: string;
        status: "open" | "fulfilled";
      }>(
        `select id, round, title, reason, status
         from public.dataroom_file_requests
         where project_id = $1
         order by created_at asc, id asc`,
        [projectId],
      ),
      client.query<{
        id: string;
        round: number;
        summary: string;
        detail: string | null;
        created_at: Date | string;
        actor_name: string | null;
        actor_email: string | null;
      }>(
        `select
           e.id,
           e.round,
           e.summary,
           e.detail,
           e.created_at,
           u."name" as actor_name,
           u."email" as actor_email
         from public.dataroom_audit_events e
         left join public."user" u on u."id" = e.actor_id
         where e.project_id = $1
         order by e.created_at asc, e.id asc`,
        [projectId],
      ),
    ]);

    const dataroomRow = dataroomResult.rows[0];
    const driveDocsFolderId = dataroomRow?.drive_docs_folder_id ?? null;
    const driveProjectFolderId = dataroomRow?.drive_project_folder_id ?? null;
    const folderForLink = driveDocsFolderId ?? driveProjectFolderId;

    const files: DataroomFileRecord[] = filesResult.rows.map((row) => ({
      id: row.id,
      driveFileId: row.drive_file_id,
      driveFolderId: row.drive_folder_id,
      fileName: row.file_name,
      mimeType: row.mime_type,
      fileSizeBytes: Number(row.file_size),
      round: row.round,
      folderLabel: formatDriveFolderLabel(projectLabel, row.round),
      driveWebViewLink:
        row.drive_web_view_link ??
        `https://drive.google.com/file/d/${encodeURIComponent(row.drive_file_id)}/view`,
      uploadedAt: formatTimestamp(row.uploaded_at),
      reviewStatus: row.review_status,
      reviewNote: row.review_note ?? undefined,
      replacementRequired: row.replacement_required,
      lockedApproved: row.locked_approved,
      replacesFileId: row.replaces_file_id ?? undefined,
      fulfillsRequestId: row.fulfills_request_id ?? undefined,
      supersededBy: row.superseded_by ?? undefined,
    }));

    const fileRequests: DataroomFileRequest[] = requestsResult.rows.map((row) => ({
      id: row.id,
      round: row.round,
      title: row.title,
      reason: row.reason,
      status: row.status,
    }));

    const auditEvents: DataroomAuditEvent[] = eventsResult.rows.map((row) => ({
      id: row.id,
      round: row.round,
      timestamp: formatTimestamp(row.created_at),
      actor: row.actor_name?.trim() || row.actor_email?.trim() || "System",
      summary: row.summary,
      detail: row.detail ?? undefined,
    }));

    return {
      projectId,
      status: dataroomRow?.status ?? "draft",
      currentRound: dataroomRow?.current_round ?? 1,
      driveProjectFolderId,
      driveDocsFolderId,
      driveFolderUrl: folderForLink ? buildDriveFolderUrl(folderForLink) : null,
      reviewerGeneralNote: dataroomRow?.reviewer_general_note ?? "",
      applicantAdditionalFilesNote: dataroomRow?.applicant_additional_files_note ?? "",
      files,
      fileRequests,
      auditEvents,
    };
  } finally {
    if (!existingClient) {
      (client as Client & { release?: () => void }).release?.();
    }
  }
}
