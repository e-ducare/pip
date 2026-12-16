"use client";

import { useRef, useState } from "react";
import {
  ACCEPTED_EXTENSIONS,
  isAllowedAttachment,
  MAX_FILE_SIZE,
  MAX_FILES_PER_REQUEST,
} from "@/lib/attachments";
import {
  canApplicantSubmitDataroom,
  createSampleDataroomState,
  formatBytes,
  formatDriveFolderLabel,
  getUnresolvedTargets,
  REVIEWER_EMAIL,
  type DataroomAuditEvent,
  type DataroomFileRecord,
  type DataroomFileRequest,
  type DataroomStatePayload,
  type DataroomStatus,
} from "@/lib/dataroom";
import { isUuid } from "@/lib/project-validation";
import {
  AuditTrailCard,
  CheckMarkIcon,
  DataroomHeader,
  EmailNotificationNotice,
  FileDocIcon,
} from "../_components/dataroom-ui";
import { ReviewerNote, StatusBadge } from "../_shared/review-ui";

// Files sent to Google Drive at the same time, so slow field connections aren't saturated.
const PARALLEL_UPLOADS = 3;

let nextFileId = 0;

type UploadItem = {
  id: string;
  file: File;
  path: string;
  progress: number;
  status: "queued" | "uploading" | "uploaded" | "failed";
  replacesFileId?: string;
  fulfillsRequestId?: string;
};

const STATUS_LABELS: Record<UploadItem["status"], string> = {
  queued: "Ready to upload",
  uploading: "Uploading",
  uploaded: "Uploaded",
  failed: "Upload failed",
};

type IncomingFile = {
  file: File;
  path: string;
  replacesFileId?: string;
  fulfillsRequestId?: string;
};

type DriveUploadResponse = {
  id: string;
  name?: string;
  webViewLink?: string;
};

function parseDriveUploadResponse(responseText: string): DriveUploadResponse | null {
  if (!responseText?.trim()) return null;
  try {
    const parsed = JSON.parse(responseText) as {
      id?: unknown;
      name?: unknown;
      webViewLink?: unknown;
    };
    if (typeof parsed.id !== "string" || !parsed.id.trim()) return null;
    return {
      id: parsed.id.trim(),
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      webViewLink: typeof parsed.webViewLink === "string" ? parsed.webViewLink : undefined,
    };
  } catch {
    return null;
  }
}

// XMLHttpRequest rather than fetch, because fetch can't report upload progress.
function uploadToDrive(uploadUrl: string, file: File, onProgress: (percent: number) => void) {
  return new Promise<DriveUploadResponse | null>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", uploadUrl);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve(parseDriveUploadResponse(request.responseText));
      } else {
        reject(new Error(`Google Drive responded with ${request.status}.`));
      }
    };
    request.onerror = () => reject(new Error("Network error."));
    request.send(file);
  });
}

function UploadCloudIcon() {
  return (
    <svg
      aria-hidden="true"
      className="h-12 w-12 text-grass"
      viewBox="0 0 48 48"
      fill="none"
      focusable="false"
    >
      <path
        d="M13.5 35.5h23a7 7 0 0 0 .6-14 13 13 0 0 0-25-2.4 8.3 8.3 0 0 0 1.4 16.4Z"
        fill="#DFFADA"
        stroke="#C1E7BB"
      />
      <circle cx="24" cy="27" r="9" fill="#189F4D" />
      <path
        d="M24 31v-8m0 0-3.2 3.2M24 23l3.2 3.2"
        stroke="white"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="m5 5 10 10M15 5 5 15"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" className="size-4" viewBox="0 0 20 20" fill="none">
      <rect x="4" y="9" width="12" height="8" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M6.75 9V6.75a3.25 3.25 0 0 1 6.5 0V9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.6"
      />
    </svg>
  );
}

export type DataroomProjectMeta = {
  title: string;
  reference: string;
  displayLabel: string;
};

export function DataroomApplicantView({
  projectId,
  projectMeta,
  initialData,
  previewMode = false,
  canSwitchView = false,
  showProjectLink = false,
}: {
  projectId: string;
  projectMeta?: DataroomProjectMeta;
  initialData?: DataroomStatePayload;
  previewMode?: boolean;
  canSwitchView?: boolean;
  showProjectLink?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const [dataroomStatus, setDataroomStatus] = useState<DataroomStatus>(
    initialData?.status ?? "draft",
  );
  const [currentRound, setCurrentRound] = useState(initialData?.currentRound ?? 1);
  const [simulateUploads, setSimulateUploads] = useState(previewMode);
  const [savedFiles, setSavedFiles] = useState<DataroomFileRecord[]>(initialData?.files ?? []);
  const [fileRequests, setFileRequests] = useState<DataroomFileRequest[]>(
    initialData?.fileRequests ?? [],
  );
  const [auditEvents, setAuditEvents] = useState<DataroomAuditEvent[]>(
    initialData?.auditEvents ?? [],
  );
  const [reviewerGeneralNote, setReviewerGeneralNote] = useState(
    initialData?.reviewerGeneralNote ?? "",
  );
  const [additionalFilesNote, setAdditionalFilesNote] = useState(
    initialData?.applicantAdditionalFilesNote ?? "",
  );

  const [items, setItems] = useState<UploadItem[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [emailPreview, setEmailPreview] = useState<{
    recipient: string;
    subject: string;
    body: string;
  } | null>(null);

  const isLocked = dataroomStatus === "approved" || dataroomStatus === "in_review";
  const isReviewCycle = dataroomStatus === "needs_revision";
  const folderDisplaySource = projectMeta?.displayLabel ?? projectId;
  const targetFolderLabel = formatDriveFolderLabel(folderDisplaySource, currentRound);
  const headerEyebrow = projectMeta
    ? `${projectMeta.reference} · ${targetFolderLabel}`
    : `PROJECT ${projectId} · ${targetFolderLabel}`;
  const isValidLiveId = isUuid(projectId);

  function applyDataroomPayload(payload: DataroomStatePayload) {
    setDataroomStatus(payload.status);
    setCurrentRound(payload.currentRound);
    setSavedFiles(payload.files);
    setFileRequests(payload.fileRequests);
    setAuditEvents(payload.auditEvents);
    setReviewerGeneralNote(payload.reviewerGeneralNote);
    setAdditionalFilesNote(payload.applicantAdditionalFilesNote);
  }

  function loadStagePreset(stage: DataroomStatus) {
    const sample = createSampleDataroomState(projectId, stage);
    setDataroomStatus(sample.status);
    setCurrentRound(sample.currentRound);
    setSavedFiles(sample.files);
    setFileRequests(sample.fileRequests);
    setAuditEvents(sample.auditEvents);
    setReviewerGeneralNote(sample.reviewerGeneralNote);
    setAdditionalFilesNote(sample.applicantAdditionalFilesNote);
    setItems([]);
    setErrors([]);
    setUploadError("");
    setConfirmation("");
    setEmailPreview(null);
    setSimulateUploads(true);
  }

  function addFiles(
    fileList: FileList | File[] | IncomingFile[],
    target?: { replacesFileId?: string; fulfillsRequestId?: string },
  ) {
    if (isUploading || isSubmitting || isLocked) return;
    setConfirmation("");
    setEmailPreview(null);
    const files: ArrayLike<File | IncomingFile> = fileList;
    const incomingFiles = Array.from(files, (item): IncomingFile => ({
      file: item instanceof File ? item : item.file,
      path: item instanceof File ? item.name : item.path,
      replacesFileId:
        item instanceof File
          ? target?.replacesFileId
          : (item.replacesFileId ?? target?.replacesFileId),
      fulfillsRequestId:
        item instanceof File
          ? target?.fulfillsRequestId
          : (item.fulfillsRequestId ?? target?.fulfillsRequestId),
    }));
    const nextErrors: string[] = [];
    const acceptedFiles: IncomingFile[] = [];
    const existingKeys = new Set(
      items
        .filter((item) => item.status !== "uploaded")
        .map(({ file, path }) => `${path.toLowerCase()}:${file.size}`),
    );

    for (const entry of incomingFiles) {
      if (!isAllowedAttachment(entry.file)) {
        nextErrors.push(
          `${entry.path}: choose a supported spreadsheet, PDF, or image with a matching file type.`,
        );
        continue;
      }

      if (entry.file.size > MAX_FILE_SIZE) {
        nextErrors.push(`${entry.path}: files must be 50 MB or smaller.`);
        continue;
      }

      const duplicateKey = `${entry.path.toLowerCase()}:${entry.file.size}`;
      if (existingKeys.has(duplicateKey)) {
        nextErrors.push(`${entry.path}: this file is already in the list.`);
        continue;
      }

      existingKeys.add(duplicateKey);
      acceptedFiles.push(entry);
    }

    if (acceptedFiles.length > 0) {
      setItems((currentItems) => {
        // Replace any previously queued file targeting the same rejected file or request slot.
        const filtered = currentItems.filter((item) => {
          if (target?.replacesFileId && item.replacesFileId === target.replacesFileId) {
            return item.status === "uploaded";
          }
          if (target?.fulfillsRequestId && item.fulfillsRequestId === target.fulfillsRequestId) {
            return item.status === "uploaded";
          }
          return true;
        });

        return [
          ...filtered,
          ...acceptedFiles.map(({ file, path, replacesFileId, fulfillsRequestId }) => ({
            id: `file-${++nextFileId}`,
            file,
            path,
            progress: 0,
            status: "queued" as const,
            replacesFileId,
            fulfillsRequestId,
          })),
        ];
      });
    }

    setErrors(nextErrors);
  }

  function openFilePicker() {
    if (isLocked) return;
    inputRef.current?.click();
  }

  function handleDragEnter(event: React.DragEvent<HTMLDivElement>) {
    if (isLocked) return;
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent<HTMLDivElement>) {
    if (isLocked) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    if (isLocked) return;
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    addFiles(event.dataTransfer.files);
  }

  function removeFile(id: string) {
    if (isUploading || isSubmitting || isLocked) return;
    setItems((currentItems) => currentItems.filter((item) => item.id !== id));
    setConfirmation("");
  }

  function clearQueue() {
    if (isUploading || isSubmitting || isLocked) return;
    setItems([]);
    setErrors([]);
    setUploadError("");
    setConfirmation("");
    setIsDragging(false);
    dragDepth.current = 0;
    if (inputRef.current) inputRef.current.value = "";
  }

  const pendingItems = items.filter((item) => item.status === "queued" || item.status === "failed");
  const uploadedCount = items.filter((item) => item.status === "uploaded").length;

  function updateItem(id: string, changes: Partial<UploadItem>) {
    setItems((currentItems) =>
      currentItems.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }

  function recordSimulatedUpload(item: UploadItem) {
    const newId = `saved-${Date.now()}-${item.id}`;
    const newRecord: DataroomFileRecord = {
      id: newId,
      fileName: item.path,
      fileSizeBytes: item.file.size,
      round: currentRound,
      folderLabel: targetFolderLabel,
      driveWebViewLink: `https://drive.google.com/file/d/uploaded-${item.id}/view`,
      uploadedAt: "Just now",
      reviewStatus: "pending",
      replacementRequired: true,
      lockedApproved: false,
      replacesFileId: item.replacesFileId,
      fulfillsRequestId: item.fulfillsRequestId,
    };

    // Supersede any earlier pending same-round upload for the same slot so repeated
    // replacements never create duplicate active files in preview mode.
    setSavedFiles((current) => [
      ...current.map((existing) => {
        if (
          existing.round === currentRound &&
          existing.reviewStatus === "pending" &&
          !existing.supersededBy &&
          ((item.replacesFileId && existing.replacesFileId === item.replacesFileId) ||
            (item.fulfillsRequestId && existing.fulfillsRequestId === item.fulfillsRequestId))
        ) {
          return { ...existing, supersededBy: newId };
        }
        return existing;
      }),
      newRecord,
    ]);

    if (item.fulfillsRequestId) {
      setFileRequests((current) =>
        current.map((req) =>
          req.id === item.fulfillsRequestId ? { ...req, status: "fulfilled" } : req,
        ),
      );
    }
  }

  // Queued and previously failed files are uploaded; failed ones can be retried with
  // another click.
  async function handleUpload() {
    if (pendingItems.length === 0 || isUploading || isSubmitting || isLocked) return;
    setIsUploading(true);
    setErrors([]);
    setUploadError("");
    setConfirmation("");

    let uploaded = 0;
    let failed = 0;
    const useSimulation = previewMode && (simulateUploads || !isValidLiveId);

    try {
      if (useSimulation) {
        for (const item of pendingItems) {
          updateItem(item.id, { status: "uploading", progress: 45 });
          await new Promise((resolve) => setTimeout(resolve, 180));
          updateItem(item.id, { status: "uploaded", progress: 100 });
          recordSimulatedUpload(item);
          uploaded++;
        }
      } else {
        for (let start = 0; start < pendingItems.length; start += MAX_FILES_PER_REQUEST) {
          const batch = pendingItems.slice(start, start + MAX_FILES_PER_REQUEST);
          const response = await fetch(`/api/projects/${projectId}/uploads`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              files: batch.map(({ file, path }) => ({
                name: path,
                type: file.type,
                size: file.size,
              })),
            }),
          });
          const result: {
            ok: boolean;
            uploadUrls?: string[];
            folderId?: string;
            error?: string;
          } = await response
            .json()
            .catch(() => ({ ok: false, error: "Could not start the upload." }));
          if (!result.ok || !result.uploadUrls || !result.folderId) {
            throw new Error(result.error ?? "Could not start the upload.");
          }
          const { uploadUrls, folderId } = result;

          const registeredBatch: Array<{
            item: UploadItem;
            driveFileId: string;
            driveWebViewLink?: string;
          }> = [];

          let nextIndex = 0;
          async function uploadNext() {
            while (nextIndex < batch.length) {
              const index = nextIndex++;
              const item = batch[index];
              updateItem(item.id, { status: "uploading", progress: 0 });
              try {
                const driveFile = await uploadToDrive(uploadUrls[index], item.file, (progress) =>
                  updateItem(item.id, { progress }),
                );
                if (!driveFile?.id) {
                  throw new Error("Drive did not return a file ID.");
                }
                registeredBatch.push({
                  item,
                  driveFileId: driveFile.id,
                  driveWebViewLink: driveFile.webViewLink,
                });
                updateItem(item.id, { status: "uploaded", progress: 100 });
                uploaded++;
              } catch {
                updateItem(item.id, { status: "failed" });
                failed++;
              }
            }
          }
          await Promise.all(
            Array.from({ length: Math.min(PARALLEL_UPLOADS, batch.length) }, uploadNext),
          );

          if (registeredBatch.length > 0) {
            const registerRes = await fetch(`/api/projects/${projectId}/dataroom/files`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                files: registeredBatch.map(({ item, driveFileId, driveWebViewLink }) => ({
                  driveFileId,
                  driveFolderId: folderId,
                  driveWebViewLink,
                  fileName: item.path,
                  mimeType: item.file.type || "application/octet-stream",
                  fileSize: item.file.size,
                  replacesFileId: item.replacesFileId,
                  fulfillsRequestId: item.fulfillsRequestId,
                })),
              }),
            });
            const registerResult: {
              ok: boolean;
              dataroom?: DataroomStatePayload;
              error?: string;
            } = await registerRes
              .json()
              .catch(() => ({ ok: false, error: "Could not register uploaded files." }));
            if (!registerResult.ok || !registerResult.dataroom) {
              throw new Error(registerResult.error ?? "Could not register uploaded files.");
            }
            applyDataroomPayload(registerResult.dataroom);
          }
        }
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not start the upload.");
      return;
    } finally {
      setIsUploading(false);
    }

    if (failed > 0) {
      setUploadError(
        `${failed} ${failed === 1 ? "file" : "files"} could not be uploaded. Select "Upload files" to try again.`,
      );
    } else if (uploaded > 0) {
      setConfirmation(
        `${uploaded} ${uploaded === 1 ? "file was" : "files were"} saved to ${targetFolderLabel}.`,
      );
    }
  }

  const approvedFiles = savedFiles.filter((file) => file.lockedApproved && !file.supersededBy);
  const rejectedFiles = savedFiles.filter(
    (file) =>
      !file.supersededBy &&
      file.reviewStatus === "rejected" &&
      file.round < currentRound &&
      !savedFiles.some(
        (other) =>
          !other.supersededBy && other.replacesFileId === file.id && other.round < currentRound,
      ),
  );
  const visibleSavedFiles = savedFiles.filter((file) => !file.supersededBy);
  const currentRoundFiles = savedFiles.filter(
    (file) => file.round === currentRound && !file.supersededBy,
  );
  const { pendingReplacements, pendingRequests } = getUnresolvedTargets(
    savedFiles,
    fileRequests,
    currentRound,
  );

  const requiredActionCount =
    rejectedFiles.filter((file) => file.replacementRequired).length + fileRequests.length;
  const remainingActionCount = pendingReplacements.length + pendingRequests.length;
  const completedActionCount = Math.max(0, requiredActionCount - remainingActionCount);

  const canSubmit = canApplicantSubmitDataroom(
    dataroomStatus,
    savedFiles,
    fileRequests,
    currentRound,
  );

  async function handleSubmitForReview() {
    if (!canSubmit || isUploading || isSubmitting) return;
    const isResubmission = dataroomStatus === "needs_revision";

    if (previewMode) {
      const roundFilesCount = currentRoundFiles.length;
      setDataroomStatus("in_review");
      setAuditEvents((current) => [
        ...current,
        {
          id: `evt-submit-${Date.now()}`,
          round: currentRound,
          timestamp: "Just now",
          actor: "Applicant",
          summary: isResubmission
            ? `Re-uploaded ${roundFilesCount} file(s) to Project ${projectId}-v${currentRound} and submitted Round ${currentRound}`
            : `Submitted Round ${currentRound} Dataroom (${roundFilesCount} file(s)) for Board review`,
          detail: `Automated email queued for ${REVIEWER_EMAIL}`,
        },
      ]);

      const noteLine =
        isResubmission && additionalFilesNote.trim()
          ? `\nApplicant note on additional files: ${additionalFilesNote.trim()}`
          : "";

      setEmailPreview({
        recipient: REVIEWER_EMAIL,
        subject: isResubmission
          ? `[PIP] Project ${projectId}: Re-uploaded files ready for review (Round ${currentRound})`
          : `[PIP] Project ${projectId}: Dataroom submitted for review`,
        body: `${roundFilesCount} ${roundFilesCount === 1 ? "file" : "files"} uploaded to ${targetFolderLabel}.${noteLine}\n\nReview link: /protected/projects/${projectId}/dataroom`,
      });
      setConfirmation(
        isResubmission
          ? `Round ${currentRound} re-submission sent for review.`
          : "Dataroom submitted for review.",
      );
      return;
    }

    setIsSubmitting(true);
    setUploadError("");
    setConfirmation("");
    try {
      const response = await fetch(`/api/projects/${projectId}/dataroom/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          additionalFilesNote: isResubmission ? additionalFilesNote : undefined,
        }),
      });
      const result: { ok: boolean; dataroom?: DataroomStatePayload; error?: string } =
        await response
          .json()
          .catch(() => ({ ok: false, error: "Could not submit Dataroom for review." }));

      if (!result.ok || !result.dataroom) {
        throw new Error(result.error ?? "Could not submit Dataroom for review.");
      }

      applyDataroomPayload(result.dataroom);
      setItems([]);
      setConfirmation(
        isResubmission
          ? `Round ${currentRound} re-submission sent for review.`
          : "Dataroom submitted for review.",
      );
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "Could not submit Dataroom for review.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-[min(100%-40px,1080px)] pt-8 pb-12 max-[600px]:w-[min(100%-24px,500px)] max-[600px]:pt-4.5">
      <DataroomHeader
        projectId={projectId}
        mode="upload"
        status={dataroomStatus}
        round={currentRound}
        previewMode={previewMode}
        canSwitchView={canSwitchView}
        showProjectLink={showProjectLink}
      />

      {previewMode && (
        <div
          className="mx-auto mb-4 flex w-[min(100%,720px)] flex-wrap items-center justify-between gap-2 rounded-[9px] border border-courgette bg-cucumber px-4 py-2.5"
          role="region"
          aria-label="Dataroom stage preview"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
              UI Preview
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-body">
              <input
                type="checkbox"
                checked={simulateUploads || !isValidLiveId}
                disabled={!isValidLiveId}
                onChange={(event) => setSimulateUploads(event.target.checked)}
                className="size-3.5 accent-grass"
              />
              Simulate Drive upload
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "draft", label: "Draft (Round 1)" },
                { key: "in_review", label: "In review" },
                { key: "needs_revision", label: "Needs revision (Round 2)" },
                { key: "approved", label: "Approved · Locked" },
              ] as const
            ).map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => loadStagePreset(preset.key)}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                  dataroomStatus === preset.key
                    ? "bg-grass text-gallifrey"
                    : "border border-grey-mid bg-gallifrey text-body hover:bg-grey-light"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <section
        className="mx-auto w-[min(100%,720px)] overflow-hidden rounded-[13px] border border-grey-mid bg-gallifrey px-9.5 pt-8.5 shadow-[0_18px_55px_rgb(28_53_87/8%),0_2px_7px_rgb(28_53_87/3%)] max-[600px]:px-5 max-[600px]:pt-6.25"
        aria-labelledby="page-title"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="mb-2.25 text-[9px] font-bold tracking-[0.17em] text-grey-ink uppercase">
              {headerEyebrow}
            </p>
            <h1
              id="page-title"
              className="text-[clamp(24px,3vw,29px)] leading-[1.16] font-bold tracking-[-0.045em] text-body"
            >
              {dataroomStatus === "approved"
                ? "Dataroom approved"
                : dataroomStatus === "in_review"
                  ? "Dataroom under review"
                  : isReviewCycle
                    ? `Re-submit documents (Round ${currentRound})`
                    : "Upload files"}
            </h1>
            {projectMeta?.title && (
              <p className="mt-1 text-[12px] font-semibold text-grass-dark">{projectMeta.title}</p>
            )}
            <p className="mt-2.75 max-w-136.25 text-[13px] leading-[1.65] text-grey-ink max-[600px]:max-w-97.5 max-[600px]:text-[12px]">
              {dataroomStatus === "approved"
                ? "All project documents were approved. File uploads are locked to protect the approved submission."
                : dataroomStatus === "in_review"
                  ? "Your files have been submitted for review. Uploads are paused until the review is complete."
                  : isReviewCycle
                    ? `Upload corrected versions for each rejected item below. Re-uploaded and additional files are saved into ${targetFolderLabel}.`
                    : "Add spreadsheets, PDFs, or images to your project. Choose files from your device or drop them into the area below."}
            </p>
          </div>
        </div>

        {dataroomStatus === "approved" && (
          <div
            className="mt-5 flex items-start gap-3 rounded-[9px] border border-grass/30 bg-cucumber px-4 py-3.5 text-grass-dark"
            role="status"
          >
            <span className="mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-grass text-gallifrey">
              <LockIcon />
            </span>
            <div>
              <p className="text-[12px] font-bold">Application approved · Uploads disabled</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-body">
                No further files can be added, replaced, or re-submitted for this project.
              </p>
              {reviewerGeneralNote && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-grass-dark">
                  <strong className="font-semibold">Reviewer note:</strong> {reviewerGeneralNote}
                </p>
              )}
            </div>
          </div>
        )}

        {dataroomStatus === "in_review" && (
          <div
            className="mt-5 flex items-start gap-3 rounded-[9px] border border-courgette bg-cucumber px-4 py-3.5 text-grass-dark"
            role="status"
          >
            <span className="mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-grass text-gallifrey">
              <CheckMarkIcon />
            </span>
            <div>
              <p className="text-[12px] font-bold">Submitted for review (Round {currentRound})</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-body">
                The reviewer ({REVIEWER_EMAIL}) has been notified. If changes are requested, you
                will receive an email with a link to re-submit here.
              </p>
            </div>
          </div>
        )}

        {isReviewCycle && (
          <div className="mt-5 grid gap-4">
            <div className="rounded-[9px] border border-[#f2d4d0] bg-[#fff8f7] px-4 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] font-bold text-[#8c3830]">
                  Changes requested in Round {currentRound - 1}
                </p>
                <span className="rounded-full bg-[#f6dfdc] px-2.5 py-0.5 text-[10px] font-bold text-[#a43d33]">
                  {completedActionCount} of {requiredActionCount} required updates uploaded
                </span>
              </div>
              {reviewerGeneralNote && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#8c3830]">
                  {reviewerGeneralNote}
                </p>
              )}
            </div>

            {rejectedFiles.length > 0 && (
              <div className="grid gap-2.5">
                <h2 className="text-[12px] font-bold text-body">
                  Rejected files requiring re-upload
                </h2>
                {rejectedFiles.map((file) => {
                  const replacementSaved = savedFiles.find(
                    (candidate) =>
                      !candidate.supersededBy &&
                      candidate.round === currentRound &&
                      candidate.replacesFileId === file.id,
                  );
                  const replacementQueued = items.find(
                    (item) => item.replacesFileId === file.id && item.status !== "uploaded",
                  );
                  const isUpdated = Boolean(replacementSaved);

                  return (
                    <article
                      key={file.id}
                      className={`rounded-[9px] border p-4 transition-colors ${
                        isUpdated ? "border-grass bg-gallifrey" : "border-red-300 bg-red-50/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[12px] font-bold text-body">{file.fileName}</span>
                            <span className="rounded-full bg-grey-light px-2 py-0.5 text-[10px] font-semibold text-grey-ink">
                              v{file.round}
                            </span>
                            <StatusBadge
                              scope="dataroom"
                              status={
                                isUpdated
                                  ? "updated"
                                  : file.replacementRequired
                                    ? "replacement_required"
                                    : "rejected_optional"
                              }
                            />
                          </div>
                          {file.reviewNote && (
                            <div className="mt-2">
                              <ReviewerNote feedback={file.reviewNote} />
                            </div>
                          )}
                        </div>

                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-grey-mid bg-gallifrey px-3 py-1.5 text-[11px] font-semibold text-body transition-colors hover:border-grass hover:bg-cucumber">
                          <input
                            type="file"
                            className="hidden"
                            accept={ACCEPTED_EXTENSIONS}
                            disabled={isUploading || isSubmitting}
                            onChange={(event) => {
                              if (event.currentTarget.files?.length) {
                                addFiles(event.currentTarget.files, { replacesFileId: file.id });
                              }
                              event.currentTarget.value = "";
                            }}
                          />
                          {isUpdated ? "Replace again" : "Select replacement"}
                        </label>
                      </div>

                      {replacementSaved && (
                        <p className="mt-2.5 text-[11px] font-medium text-grass-dark">
                          ✓ Uploaded to {replacementSaved.folderLabel}: {replacementSaved.fileName}
                        </p>
                      )}
                      {!replacementSaved && replacementQueued && (
                        <p className="mt-2.5 text-[11px] text-grey-ink">
                          Queued for upload:{" "}
                          <strong className="text-body">{replacementQueued.path}</strong> (click
                          &ldquo;Upload files&rdquo; below)
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {fileRequests.length > 0 && (
              <div className="grid gap-2.5">
                <h2 className="text-[12px] font-bold text-body">Requested additional files</h2>
                {fileRequests.map((req) => {
                  const fulfilledFile = savedFiles.find(
                    (candidate) =>
                      !candidate.supersededBy &&
                      candidate.round === currentRound &&
                      candidate.fulfillsRequestId === req.id,
                  );
                  const queuedForReq = items.find(
                    (item) => item.fulfillsRequestId === req.id && item.status !== "uploaded",
                  );
                  const isFulfilled = req.status === "fulfilled" || Boolean(fulfilledFile);

                  return (
                    <article
                      key={req.id}
                      className={`rounded-[9px] border p-4 ${
                        isFulfilled ? "border-grass bg-gallifrey" : "border-red-300 bg-red-50/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[12px] font-bold text-body">{req.title}</span>
                            <StatusBadge
                              scope="dataroom"
                              status={isFulfilled ? "updated" : "required_missing"}
                            />
                          </div>
                          <p className="mt-1.5 text-[11px] leading-relaxed text-[#8c3830]">
                            {req.reason}
                          </p>
                        </div>

                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-grey-mid bg-gallifrey px-3 py-1.5 text-[11px] font-semibold text-body transition-colors hover:border-grass hover:bg-cucumber">
                          <input
                            type="file"
                            className="hidden"
                            accept={ACCEPTED_EXTENSIONS}
                            disabled={isUploading || isSubmitting}
                            onChange={(event) => {
                              if (event.currentTarget.files?.length) {
                                addFiles(event.currentTarget.files, { fulfillsRequestId: req.id });
                              }
                              event.currentTarget.value = "";
                            }}
                          />
                          {isFulfilled ? "Upload new file" : "Select file"}
                        </label>
                      </div>
                      {fulfilledFile && (
                        <p className="mt-2.5 text-[11px] font-medium text-grass-dark">
                          ✓ Uploaded to {fulfilledFile.folderLabel}: {fulfilledFile.fileName}
                        </p>
                      )}
                      {!fulfilledFile && queuedForReq && (
                        <p className="mt-2.5 text-[11px] text-grey-ink">
                          Queued for upload:{" "}
                          <strong className="text-body">{queuedForReq.path}</strong> (click
                          &ldquo;Upload files&rdquo; below)
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {approvedFiles.length > 0 && (
          <section className="mt-5" aria-label="Approved and locked files">
            <h2 className="mb-2 text-[12px] font-bold text-body">Approved documents (locked)</h2>
            <ul className="grid gap-1.5">
              {approvedFiles.map((file) => (
                <li
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-grey-mid bg-grey-light px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <FileDocIcon className="size-4.5 text-grass" />
                    <span className="text-[11px] font-semibold text-body">{file.fileName}</span>
                    <span className="text-[10px] text-grey-ink">
                      {formatBytes(file.fileSizeBytes)} · {file.folderLabel}
                    </span>
                  </div>
                  <StatusBadge scope="dataroom" status="locked" />
                </li>
              ))}
            </ul>
          </section>
        )}

        {visibleSavedFiles.length > 0 && !isReviewCycle && dataroomStatus !== "approved" && (
          <section className="mt-5" aria-label="Saved files in Dataroom">
            <h2 className="mb-2 text-[12px] font-bold text-body">
              Files in Dataroom ({visibleSavedFiles.length})
            </h2>
            <ul className="grid gap-1.5">
              {visibleSavedFiles.map((file) => (
                <li
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-grey-mid bg-gallifrey px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <FileDocIcon className="size-4.5 text-grass" />
                    <span className="text-[11px] font-semibold text-body">{file.fileName}</span>
                    <span className="text-[10px] text-grey-ink">
                      {formatBytes(file.fileSizeBytes)} · {file.folderLabel}
                    </span>
                  </div>
                  <span className="rounded-full bg-grey-light px-2.5 py-0.5 text-[10px] font-semibold text-grey-ink">
                    Saved in Drive
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!isLocked && (
          <>
            <input
              ref={inputRef}
              className="hidden"
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              multiple
              aria-label="Choose project attachments"
              onChange={(event) => {
                if (event.currentTarget.files) addFiles(event.currentTarget.files);
                event.currentTarget.value = "";
              }}
            />

            <div className={isReviewCycle ? "mt-5" : "mt-1"}>
              {isReviewCycle && (
                <h2 className="mb-2 text-[12px] font-bold text-body">
                  Additional files (optional)
                </h2>
              )}
              <div
                className={`flex min-h-53.25 cursor-pointer flex-col items-center justify-center rounded-[8px] border-[1.5px] border-courgette bg-cucumber px-4.5 pt-5.5 pb-4.75 outline-none transition-[border-color,background-color,box-shadow] duration-150 hover:border-grass hover:bg-semi-courgette focus-visible:border-grass focus-visible:bg-semi-courgette focus-visible:shadow-[0_0_0_3px_rgb(24_159_77/17%)] max-[600px]:min-h-51.25 max-[600px]:px-3 ${
                  isDragging
                    ? "border-solid border-grass-dark bg-semi-courgette shadow-[inset_0_0_0_2px_rgb(24_159_77/9%)]"
                    : "border-dashed border-courgette bg-cucumber"
                }`}
                role="group"
                aria-label="Choose or drop project files"
                aria-describedby="dropzone-help"
                onClick={openFilePicker}
                onDragEnter={handleDragEnter}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <div className="mb-1.75 grid h-14 w-16 place-items-center">
                  <UploadCloudIcon />
                </div>
                <p className="text-[13px] font-semibold text-body">
                  {isDragging ? "Drop your files to add them" : "Drag and drop files here"}
                </p>
                <div>
                  <button
                    className="cursor-pointer text-[12px] font-bold text-accent underline underline-offset-3 hover:text-accent-foreground"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      openFilePicker();
                    }}
                  >
                    Browse files
                  </button>
                </div>
                <p className="mt-3 text-[10px] text-grey-ink" id="dropzone-help">
                  Select multiple files if needed. Maximum size is 50 MB per file.
                </p>

                <span className="mt-2.75 text-[9px] font-bold tracking-widest text-grey-ink">
                  Ensure the files are named appropriately before uploading.
                </span>
              </div>

              {isReviewCycle && (
                <label className="mt-3.5 block">
                  <span className="mb-1.5 block text-[11px] font-bold text-body">
                    If any additional files, apart from those specified for changes, were added
                    explain why
                  </span>
                  <textarea
                    rows={3}
                    value={additionalFilesNote}
                    onChange={(event) => setAdditionalFilesNote(event.target.value)}
                    placeholder="Optional: explain any extra supporting documents added during this review cycle."
                    className="w-full resize-y rounded-[8px] border border-grey-mid bg-gallifrey px-3 py-2.5 text-[12px] leading-relaxed text-body outline-none placeholder:text-grey-ink focus:border-grass focus:ring-3 focus:ring-grass/15"
                  />
                </label>
              )}
            </div>
          </>
        )}

        {errors.length > 0 && (
          <div
            className="mt-3.5 flex gap-2.5 rounded-[7px] border border-[#f2d4d0] bg-[#fff8f7] px-3.25 py-3 text-[11px] leading-normal text-[#8c3830]"
            role="alert"
          >
            <span
              className="grid size-4.25 flex-none place-items-center rounded-full bg-[#f6dfdc] text-[11px] font-bold text-[#a43d33]"
              aria-hidden="true"
            >
              !
            </span>
            <div>
              <strong className="mb-0.75 block">Some files could not be added</strong>
              <ul className="grid gap-0.5 pl-3.75">
                {errors.map((error, index) => (
                  <li key={`${index}-${error}`}>{error}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {uploadError && (
          <div
            className="mt-3.5 flex gap-2.5 rounded-[7px] border border-[#f2d4d0] bg-[#fff8f7] px-3.25 py-3 text-[11px] leading-normal text-[#8c3830]"
            role="alert"
          >
            <span
              className="grid size-4.25 flex-none place-items-center rounded-full bg-[#f6dfdc] text-[11px] font-bold text-[#a43d33]"
              aria-hidden="true"
            >
              !
            </span>
            <div>
              <strong className="mb-0.75 block">Upload problem</strong>
              {uploadError}
            </div>
          </div>
        )}

        {items.length > 0 && (
          <section className="mt-6.25" aria-labelledby="file-list-title">
            <div className="mb-2.75 flex items-center justify-between gap-3">
              <div>
                <h2 id="file-list-title" className="text-[12px] font-bold text-body">
                  Selected files
                </h2>
                <p className="mt-1 text-[10px] text-grey-ink">
                  {items.length} {items.length === 1 ? "file" : "files"} · {uploadedCount} uploaded
                </p>
              </div>
              <span className="rounded-[20px] bg-grey-light px-2 py-1.25 text-[9px] font-semibold text-grey-ink">
                {pendingItems.length} queued
              </span>
            </div>

            <ul className="grid gap-2">
              {items.map((item) => (
                <li
                  className="flex min-w-0 items-center gap-3 rounded-[8px] border border-grey-mid bg-gallifrey px-3 pt-3 pb-2.75 max-[600px]:gap-2 max-[600px]:pr-2 max-[600px]:pl-2.25"
                  key={item.id}
                >
                  <span className="grid size-8.75 flex-none place-items-center rounded-[7px] border border-grey-mid bg-gallifrey text-grass">
                    <FileDocIcon className="size-5.25" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-2.25 flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.25 gap-y-0.75">
                        <span
                          className="max-w-full truncate text-[11px] font-semibold text-body"
                          title={item.path}
                        >
                          {item.path}
                        </span>
                        <span className="text-[9px] whitespace-nowrap text-grey-ink">
                          {formatBytes(item.file.size)}
                        </span>
                      </div>
                      <span
                        className={`inline-flex flex-none items-center gap-1.25 text-[9px] max-[600px]:max-w-23 max-[600px]:flex-wrap max-[600px]:justify-end max-[600px]:text-right ${
                          item.status === "uploaded"
                            ? "text-grass"
                            : item.status === "failed"
                              ? "text-[#a43d33]"
                              : "text-grey-ink"
                        }`}
                        role="status"
                      >
                        {item.status === "uploaded" && <CheckMarkIcon />}
                        {item.status === "uploading" && (
                          <span className="size-2.5 animate-spin rounded-full border-[1.5px] border-grey-mid border-t-grass" />
                        )}
                        {STATUS_LABELS[item.status]}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.25">
                      <div
                        className="h-1.25 flex-1 overflow-hidden rounded-[5px] bg-grey-mid"
                        role="progressbar"
                        aria-label={`Upload progress for ${item.file.name}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={item.progress}
                      >
                        <span
                          className="block h-full rounded-[inherit] bg-linear-to-r from-grass-dark to-grass transition-[width] duration-120 ease-linear"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                      <span className="min-w-6.75 text-right text-[9px] text-grey-ink">
                        {item.progress}%
                      </span>
                    </div>
                  </div>
                  {(item.status === "queued" || item.status === "failed") && (
                    <button
                      className="ml-0.5 grid size-6.75 flex-none cursor-pointer place-items-center rounded-[6px] text-grey-ink transition-colors duration-140 hover:bg-grey-light hover:text-body"
                      type="button"
                      aria-label={`Remove ${item.file.name}`}
                      disabled={isUploading || isSubmitting}
                      onClick={() => removeFile(item.id)}
                    >
                      <CloseIcon />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {confirmation && (
          <p
            className="mt-3.5 flex items-start gap-2.25 rounded-[7px] border border-courgette bg-cucumber px-3 py-2.75 text-[11px] leading-normal text-grass"
            role="status"
          >
            <span className="grid size-4.5 flex-none place-items-center rounded-full bg-semi-courgette">
              <CheckMarkIcon />
            </span>
            {confirmation}
          </p>
        )}

        {previewMode && emailPreview && (
          <EmailNotificationNotice
            recipient={emailPreview.recipient}
            subject={emailPreview.subject}
            body={emailPreview.body}
          />
        )}

        <div className="mt-4.75 flex items-start gap-2.25 rounded-[7px] bg-grey-light px-3 py-2.75">
          <span
            className="grid size-4 flex-none place-items-center rounded-full border border-grey-ink font-serif text-[11px] font-bold text-grey-ink italic"
            aria-hidden="true"
          >
            i
          </span>
          <p className="text-[10px] leading-[1.55] text-grey-ink">
            <strong className="text-body">Secure upload.</strong>{" "}
            {dataroomStatus === "approved"
              ? "This Dataroom is approved and locked against edits."
              : `Files are saved to ${targetFolderLabel} in the E-ducare Google Drive when you select Upload files.`}
          </p>
        </div>

        <footer className="-mx-9.5 mt-5.5 flex flex-wrap items-center justify-between gap-2.25 border-t border-grey-mid bg-gallifrey px-9.5 py-4 max-[600px]:-mx-5 max-[600px]:px-5">
          <div className="flex flex-wrap gap-2.25">
            <button
              className="inline-flex min-h-9.5 cursor-pointer items-center justify-center gap-4.25 rounded-[6px] border border-grey-mid bg-gallifrey px-4 text-[11px] font-semibold text-body transition duration-150 hover:border-grey-ink hover:bg-grey-light disabled:cursor-not-allowed disabled:opacity-50"
              type="button"
              disabled={isUploading || isSubmitting || isLocked}
              onClick={clearQueue}
            >
              Cancel
            </button>
            <button
              className="inline-flex min-h-9.5 min-w-32 cursor-pointer items-center justify-center gap-3 rounded-[6px] border border-grey-mid bg-gallifrey px-4 text-[11px] font-semibold text-body transition duration-150 enabled:hover:border-grass enabled:hover:bg-cucumber disabled:cursor-not-allowed disabled:bg-grey-light disabled:text-grey-ink"
              type="button"
              disabled={pendingItems.length === 0 || isUploading || isSubmitting || isLocked}
              onClick={handleUpload}
            >
              {isUploading ? "Uploading…" : "Upload files"}
              <span className="text-[15px] leading-none font-normal" aria-hidden="true">
                →
              </span>
            </button>
          </div>

          <button
            className="inline-flex min-h-9.5 min-w-40 cursor-pointer items-center justify-center gap-3 rounded-[6px] border border-grass bg-grass px-4 text-[11px] font-semibold text-gallifrey transition duration-150 enabled:hover:-translate-y-px enabled:hover:border-grass-mid enabled:hover:bg-grass-mid disabled:cursor-not-allowed disabled:border-grey-mid disabled:bg-grey-light disabled:text-grey-ink"
            type="button"
            disabled={!canSubmit || isUploading || isSubmitting || isLocked}
            onClick={handleSubmitForReview}
          >
            {isSubmitting
              ? "Submitting…"
              : isReviewCycle
                ? "Submit re-upload"
                : "Submit for review"}
            <span className="text-[15px] leading-none font-normal" aria-hidden="true">
              →
            </span>
          </button>
        </footer>
      </section>

      <div className="mx-auto w-[min(100%,720px)]">
        <AuditTrailCard events={auditEvents} />
      </div>

      <p className="mt-4.25 text-center text-[10px] text-grey-ink">
        E-ducare · Project file portal
      </p>
    </main>
  );
}
