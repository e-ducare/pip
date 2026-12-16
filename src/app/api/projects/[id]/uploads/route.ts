import { headers } from "next/headers";
import { isAllowedAttachment, MAX_FILE_SIZE, MAX_FILES_PER_REQUEST } from "@/lib/attachments";
import { auth } from "@/lib/auth";
import { requiredEnv } from "@/lib/auth-env";
import type { DataroomStatus } from "@/lib/dataroom";
import { canUploadToProjectDataroom, getProjectDataroomMeta } from "@/lib/dataroom-server";
import { pool } from "@/lib/db";
import { findOrCreateRoundFolder, startResumableUpload } from "@/lib/google-drive";
import { isUuid } from "@/lib/project-validation";

export const runtime = "nodejs";

type UploadRequest = { name?: unknown; type?: unknown; size?: unknown };

const isValidFile = (file: UploadRequest): file is { name: string; type: string; size: number } =>
  typeof file.name === "string" &&
  file.name.trim() !== "" &&
  typeof file.type === "string" &&
  typeof file.size === "number" &&
  file.size > 0 &&
  file.size <= MAX_FILE_SIZE &&
  isAllowedAttachment({ name: file.name, type: file.type });

type DataroomFolderRow = {
  status: DataroomStatus;
  current_round: number;
  drive_project_folder_id: string | null;
  drive_docs_folder_id: string | null;
  drive_round_folders: Record<string, string> | null;
};

function parseRoundFolders(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const entries = Object.entries(raw).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
  );
  return Object.fromEntries(entries);
}

// Starts one Drive upload session per file. The browser then uploads each file
// directly to Google with the returned URLs.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to upload." }, { status: 401 });
  }

  const { id: projectId } = await params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  let files: UploadRequest[];
  try {
    ({ files } = await request.json());
  } catch {
    return Response.json({ ok: false, error: "Invalid upload request." }, { status: 400 });
  }
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES_PER_REQUEST) {
    return Response.json(
      { ok: false, error: `Upload between 1 and ${MAX_FILES_PER_REQUEST} files at a time.` },
      { status: 400 },
    );
  }
  if (!files.every(isValidFile)) {
    return Response.json(
      { ok: false, error: "Only spreadsheets, PDFs and images up to 50 MB can be uploaded." },
      { status: 400 },
    );
  }

  const origin = requestHeaders.get("origin") ?? new URL(requiredEnv("BETTER_AUTH_URL")).origin;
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

    // Fast path: check if the dataroom row and target round folder ID are already cached.
    const existingResult = await client.query<DataroomFolderRow>(
      `select
         status,
         current_round,
         drive_project_folder_id,
         drive_docs_folder_id,
         drive_round_folders
       from public.project_datarooms
       where project_id = $1`,
      [projectId],
    );

    const existing = existingResult.rows[0];
    if (existing?.status === "approved") {
      return Response.json(
        { ok: false, error: "This project's Dataroom is approved and locked." },
        { status: 403 },
      );
    }
    if (existing?.status === "in_review") {
      return Response.json(
        { ok: false, error: "This project's Dataroom is currently under review." },
        { status: 409 },
      );
    }

    const existingRoundFolders = parseRoundFolders(existing?.drive_round_folders);
    let currentRound = existing?.current_round ?? 1;
    let folderId: string | undefined =
      currentRound <= 1
        ? (existing?.drive_docs_folder_id ?? undefined)
        : existingRoundFolders[String(currentRound)];

    // Cold start: serialize Drive folder creation per project with a transaction advisory lock
    // so concurrent upload batches never create duplicate Drive folders.
    if (!existing || !folderId) {
      await client.query("BEGIN");
      inTransaction = true;
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [`dataroom:${projectId}`]);
      await client.query(
        `insert into public.project_datarooms (project_id)
         values ($1)
         on conflict (project_id) do nothing`,
        [projectId],
      );

      const lockedResult = await client.query<DataroomFolderRow>(
        `select
           status,
           current_round,
           drive_project_folder_id,
           drive_docs_folder_id,
           drive_round_folders
         from public.project_datarooms
         where project_id = $1
         for update`,
        [projectId],
      );
      const locked = lockedResult.rows[0];
      if (locked.status === "approved") {
        await client.query("ROLLBACK");
        inTransaction = false;
        return Response.json(
          { ok: false, error: "This project's Dataroom is approved and locked." },
          { status: 403 },
        );
      }
      if (locked.status === "in_review") {
        await client.query("ROLLBACK");
        inTransaction = false;
        return Response.json(
          { ok: false, error: "This project's Dataroom is currently under review." },
          { status: 409 },
        );
      }

      currentRound = locked.current_round;
      const lockedRoundFolders = parseRoundFolders(locked.drive_round_folders);
      const resolved = await findOrCreateRoundFolder(
        projectId,
        currentRound,
        project.displayLabel,
        {
          projectFolderId: locked.drive_project_folder_id,
          docsFolderId: locked.drive_docs_folder_id,
          roundFolders: lockedRoundFolders,
        },
      );

      const nextRoundFolders =
        currentRound >= 2
          ? { ...lockedRoundFolders, [String(currentRound)]: resolved.folderId }
          : lockedRoundFolders;

      await client.query(
        `update public.project_datarooms
         set drive_project_folder_id = $1,
             drive_docs_folder_id = $2,
             drive_round_folders = $3::jsonb
         where project_id = $4`,
        [
          resolved.projectFolderId,
          resolved.docsFolderId,
          JSON.stringify(nextRoundFolders),
          projectId,
        ],
      );

      await client.query("COMMIT");
      inTransaction = false;
      folderId = resolved.folderId;
    }

    const targetFolderId = folderId;
    const uploadUrls = await Promise.all(
      files.map((file) => startResumableUpload(file, targetFolderId, origin)),
    );
    return Response.json({
      ok: true,
      uploadUrls,
      folderId: targetFolderId,
      round: currentRound,
    });
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch(() => {});
    }
    console.error("Failed to start Drive uploads:", error);
    return Response.json({ ok: false, error: "Could not start the upload." }, { status: 502 });
  } finally {
    client.release();
  }
}
