import { headers } from "next/headers";
import { MAX_FILE_SIZE } from "@/lib/attachments";
import { auth } from "@/lib/auth";
import type { DataroomStatus } from "@/lib/dataroom";
import {
  canUploadToProjectDataroom,
  getDataroomState,
  getProjectDataroomMeta,
} from "@/lib/dataroom-server";
import { pool } from "@/lib/db";
import { getDriveFileMetadata } from "@/lib/google-drive";
import { isUuid } from "@/lib/project-validation";

export const runtime = "nodejs";

type IncomingFilePayload = {
  driveFileId?: unknown;
  driveFolderId?: unknown;
  driveWebViewLink?: unknown;
  fileName?: unknown;
  mimeType?: unknown;
  fileSize?: unknown;
  replacesFileId?: unknown;
  fulfillsRequestId?: unknown;
};

type ValidatedFilePayload = {
  driveFileId: string;
  driveFolderId: string;
  driveWebViewLink: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  replacesFileId: string | null;
  fulfillsRequestId: string | null;
};

function validateFileEntry(raw: IncomingFilePayload): ValidatedFilePayload | null {
  if (typeof raw.driveFileId !== "string" || raw.driveFileId.trim().length === 0) return null;
  if (typeof raw.driveFolderId !== "string" || raw.driveFolderId.trim().length === 0) return null;
  if (typeof raw.fileName !== "string" || raw.fileName.trim().length === 0) return null;
  if (
    typeof raw.fileSize !== "number" ||
    !Number.isFinite(raw.fileSize) ||
    raw.fileSize <= 0 ||
    raw.fileSize > MAX_FILE_SIZE
  ) {
    return null;
  }

  let replacesFileId: string | null = null;
  if (
    raw.replacesFileId !== undefined &&
    raw.replacesFileId !== null &&
    raw.replacesFileId !== ""
  ) {
    if (typeof raw.replacesFileId !== "string" || !isUuid(raw.replacesFileId)) return null;
    replacesFileId = raw.replacesFileId;
  }

  let fulfillsRequestId: string | null = null;
  if (
    raw.fulfillsRequestId !== undefined &&
    raw.fulfillsRequestId !== null &&
    raw.fulfillsRequestId !== ""
  ) {
    if (typeof raw.fulfillsRequestId !== "string" || !isUuid(raw.fulfillsRequestId)) return null;
    fulfillsRequestId = raw.fulfillsRequestId;
  }

  const mimeType =
    typeof raw.mimeType === "string" && raw.mimeType.trim().length > 0
      ? raw.mimeType.trim()
      : "application/octet-stream";

  const driveWebViewLink =
    typeof raw.driveWebViewLink === "string" && raw.driveWebViewLink.trim().length > 0
      ? raw.driveWebViewLink.trim()
      : null;

  return {
    driveFileId: raw.driveFileId.trim(),
    driveFolderId: raw.driveFolderId.trim(),
    driveWebViewLink,
    fileName: raw.fileName.trim(),
    mimeType,
    fileSize: Math.round(raw.fileSize),
    replacesFileId,
    fulfillsRequestId,
  };
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to register files." }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid file payload." }, { status: 400 });
  }

  if (!rawBody || typeof rawBody !== "object") {
    return Response.json({ ok: false, error: "Invalid file payload." }, { status: 400 });
  }

  const rawFiles: unknown[] = Array.isArray((rawBody as { files?: unknown }).files)
    ? (rawBody as { files: unknown[] }).files
    : [rawBody];

  if (rawFiles.length === 0) {
    return Response.json({ ok: false, error: "Provide at least one file." }, { status: 400 });
  }

  const validatedFiles: ValidatedFilePayload[] = [];
  for (const entry of rawFiles) {
    if (!entry || typeof entry !== "object") {
      return Response.json({ ok: false, error: "Invalid file entry." }, { status: 400 });
    }
    const parsed = validateFileEntry(entry as IncomingFilePayload);
    if (!parsed) {
      return Response.json(
        { ok: false, error: "One or more uploaded file records are invalid." },
        { status: 400 },
      );
    }
    validatedFiles.push(parsed);
  }

  // Resolve any missing webViewLink outside the DB transaction.
  const enrichedFiles = await Promise.all(
    validatedFiles.map(async (file) => {
      if (file.driveWebViewLink) return file;
      try {
        const meta = await getDriveFileMetadata(file.driveFileId);
        return {
          ...file,
          driveWebViewLink:
            meta.webViewLink ??
            `https://drive.google.com/file/d/${encodeURIComponent(file.driveFileId)}/view`,
        };
      } catch {
        return {
          ...file,
          driveWebViewLink: `https://drive.google.com/file/d/${encodeURIComponent(file.driveFileId)}/view`,
        };
      }
    }),
  );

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
        { ok: false, error: "You do not have permission to upload files to this project." },
        { status: 403 },
      );
    }

    await client.query("BEGIN");
    inTransaction = true;

    await client.query(
      `insert into public.project_datarooms (project_id)
       values ($1)
       on conflict (project_id) do nothing`,
      [projectId],
    );

    const dataroomResult = await client.query<{
      status: DataroomStatus;
      current_round: number;
    }>(
      `select status, current_round
       from public.project_datarooms
       where project_id = $1
       for update`,
      [projectId],
    );
    const dataroomRow = dataroomResult.rows[0];

    if (dataroomRow.status === "approved") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        { ok: false, error: "This project's Dataroom is approved and locked." },
        { status: 403 },
      );
    }
    if (dataroomRow.status === "in_review") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return Response.json(
        { ok: false, error: "This project's Dataroom is currently under review." },
        { status: 409 },
      );
    }

    let insertedCount = 0;

    for (const file of enrichedFiles) {
      if (file.replacesFileId) {
        const targetCheck = await client.query<{ id: string }>(
          `select id from public.dataroom_files where id = $1 and project_id = $2`,
          [file.replacesFileId, projectId],
        );
        if (targetCheck.rowCount === 0) {
          await client.query("ROLLBACK");
          inTransaction = false;
          return Response.json(
            { ok: false, error: "Replacement target file does not belong to this project." },
            { status: 400 },
          );
        }
      }

      if (file.fulfillsRequestId) {
        const requestCheck = await client.query<{ id: string }>(
          `select id from public.dataroom_file_requests where id = $1 and project_id = $2`,
          [file.fulfillsRequestId, projectId],
        );
        if (requestCheck.rowCount === 0) {
          await client.query("ROLLBACK");
          inTransaction = false;
          return Response.json(
            { ok: false, error: "Requested file item does not belong to this project." },
            { status: 400 },
          );
        }
      }

      const insertResult = await client.query<{ id: string }>(
        `insert into public.dataroom_files (
           project_id,
           round,
           drive_file_id,
           drive_folder_id,
           drive_web_view_link,
           file_name,
           mime_type,
           file_size,
           replaces_file_id,
           fulfills_request_id,
           uploaded_by
         )
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (project_id, drive_file_id) do nothing
         returning id`,
        [
          projectId,
          dataroomRow.current_round,
          file.driveFileId,
          file.driveFolderId,
          file.driveWebViewLink,
          file.fileName,
          file.mimeType,
          file.fileSize,
          file.replacesFileId,
          file.fulfillsRequestId,
          session.user.id,
        ],
      );

      const newFileId = insertResult.rows[0]?.id;
      if (!newFileId) continue;
      insertedCount += 1;

      // Supersede any earlier pending same-round replacement for the same rejected file slot
      // so clicking "Replace again" never creates duplicate active files in the checklist.
      if (file.replacesFileId) {
        await client.query(
          `update public.dataroom_files
           set superseded_by = $1
           where project_id = $2
             and round = $3
             and review_status = 'pending'
             and superseded_by is null
             and replaces_file_id = $4
             and id <> $1`,
          [newFileId, projectId, dataroomRow.current_round, file.replacesFileId],
        );
      }

      if (file.fulfillsRequestId) {
        await client.query(
          `update public.dataroom_files
           set superseded_by = $1
           where project_id = $2
             and round = $3
             and review_status = 'pending'
             and superseded_by is null
             and fulfills_request_id = $4
             and id <> $1`,
          [newFileId, projectId, dataroomRow.current_round, file.fulfillsRequestId],
        );

        await client.query(
          `update public.dataroom_file_requests
           set status = 'fulfilled'
           where id = $1 and project_id = $2`,
          [file.fulfillsRequestId, projectId],
        );
      }
    }

    if (insertedCount > 0) {
      await client.query(
        `insert into public.dataroom_audit_events (
           project_id,
           round,
           event_type,
           actor_id,
           summary,
           metadata
         )
         values ($1, $2, 'files_uploaded', $3, $4, $5::jsonb)`,
        [
          projectId,
          dataroomRow.current_round,
          session.user.id,
          `Uploaded ${insertedCount} ${insertedCount === 1 ? "file" : "files"} in Round ${dataroomRow.current_round}`,
          JSON.stringify({ fileCount: insertedCount }),
        ],
      );
    }

    await client.query("COMMIT");
    inTransaction = false;

    const dataroom = await getDataroomState(projectId, project.displayLabel, client);
    return Response.json({ ok: true, dataroom });
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch(() => {});
    }
    console.error("Failed to register Dataroom files:", error);
    return Response.json(
      { ok: false, error: "Could not register uploaded files." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
