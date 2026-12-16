"use client";

import { useState } from "react";
import {
  canReviewerSubmitReview,
  createSampleDataroomState,
  formatBytes,
  formatDriveFolderLabel,
  getActiveReviewFiles,
  type AdditionalFileRequestDraft,
  type DataroomAuditEvent,
  type DataroomFileRecord,
  type DataroomFileRequest,
  type DataroomStatePayload,
  type DataroomStatus,
  type FileReviewDecision,
} from "@/lib/dataroom";
import {
  AuditTrailCard,
  DataroomHeader,
  EmailNotificationNotice,
  FileDocIcon,
} from "../_components/dataroom-ui";
import { StatusBadge } from "../_shared/review-ui";
import type { DataroomProjectMeta } from "../dataroom-applicant/dataroom-applicant-view";

type ReviewerPreset = "round1" | "round2" | "approved";

function buildRound2ReviewPreset(projectId: string) {
  const base = createSampleDataroomState(projectId, "needs_revision");
  const v2Folder = formatDriveFolderLabel(projectId, 2);

  const files: DataroomFileRecord[] = [
    base.files[0], // Site_Layout_Plan.pdf (approved & locked in round 1)
    base.files[1], // Budget_Summary_2026.xlsx (superseded by v2)
    {
      id: "file-v2-budget",
      fileName: "Budget_Summary_2026_v2.xlsx",
      fileSizeBytes: 268_120,
      round: 2,
      folderLabel: v2Folder,
      driveWebViewLink: "https://drive.google.com/file/d/sample-budget-v2/view",
      uploadedAt: "2026-12-09 14:10",
      reviewStatus: "pending",
      replacementRequired: true,
      lockedApproved: false,
      replacesFileId: "file-v1-budget",
    },
    base.files[2], // Supplier_Quote_01.pdf (superseded by v2)
    {
      id: "file-v2-quote",
      fileName: "Supplier_Quote_01_Updated.pdf",
      fileSizeBytes: 640_900,
      round: 2,
      folderLabel: v2Folder,
      driveWebViewLink: "https://drive.google.com/file/d/sample-quote-v2/view",
      uploadedAt: "2026-12-09 14:11",
      reviewStatus: "pending",
      replacementRequired: true,
      lockedApproved: false,
      replacesFileId: "file-v1-quote",
    },
    {
      id: "file-v2-clearance",
      fileName: "Signed_Compliance_Clearance.pdf",
      fileSizeBytes: 512_000,
      round: 2,
      folderLabel: v2Folder,
      driveWebViewLink: "https://drive.google.com/file/d/sample-clearance/view",
      uploadedAt: "2026-12-09 14:12",
      reviewStatus: "pending",
      replacementRequired: true,
      lockedApproved: false,
      fulfillsRequestId: "req-1",
    },
    {
      id: "file-v2-schedule",
      fileName: "Delivery_Schedule_Extra.pdf",
      fileSizeBytes: 184_320,
      round: 2,
      folderLabel: v2Folder,
      driveWebViewLink: "https://drive.google.com/file/d/sample-schedule/view",
      uploadedAt: "2026-12-09 14:12",
      reviewStatus: "pending",
      replacementRequired: true,
      lockedApproved: false,
    },
  ];

  const auditEvents: DataroomAuditEvent[] = [
    ...base.auditEvents,
    {
      id: "evt-3",
      round: 2,
      timestamp: "2026-12-09 14:13",
      actor: "Applicant",
      summary: `Re-uploaded 4 files to Project ${projectId}-v2 and submitted Round 2`,
      detail: "Included explanation for additional delivery schedule document.",
    },
  ];

  return {
    status: "in_review" as DataroomStatus,
    currentRound: 2,
    driveFolderUrl: base.driveFolderUrl,
    reviewerGeneralNote: "",
    applicantAdditionalFilesNote:
      "Added Delivery_Schedule_Extra.pdf so the Board can verify lead times match the updated supplier quote.",
    files,
    fileRequests: [
      { ...base.fileRequests[0], status: "fulfilled" },
    ] satisfies DataroomFileRequest[],
    auditEvents,
  };
}

function initialDecisionsFor(files: DataroomFileRecord[]): Record<string, FileReviewDecision> {
  const entries = files.map((file) => [
    file.id,
    {
      status: file.lockedApproved ? ("approved" as const) : file.reviewStatus,
      reviewNote: file.reviewNote ?? "",
      replacementRequired: file.replacementRequired,
    },
  ]);
  return Object.fromEntries(entries);
}

function ApproveCircleIcon({ active }: { active: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`size-6 transition-transform ${active ? "scale-105" : ""}`}
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle
        cx="12"
        cy="12"
        r="9.5"
        fill={active ? "#189F4D" : "transparent"}
        stroke={active ? "#189F4D" : "#22C55E"}
        strokeWidth="1.8"
      />
      <path
        d="m8 12.2 2.7 2.7 5.3-5.6"
        stroke={active ? "#FFFFFF" : "#189F4D"}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function RejectCrossIcon({ active }: { active: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`size-6 transition-transform ${active ? "scale-105" : ""}`}
      viewBox="0 0 24 24"
      fill="none"
    >
      {active && <circle cx="12" cy="12" r="9.5" fill="#DC2626" />}
      <path
        d="m8.2 8.2 7.6 7.6M15.8 8.2l-7.6 7.6"
        stroke={active ? "#FFFFFF" : "#EF4444"}
        strokeLinecap="round"
        strokeWidth="2.2"
      />
    </svg>
  );
}

function ExternalLinkIcon() {
  return (
    <svg aria-hidden="true" className="size-3.5" viewBox="0 0 20 20" fill="none">
      <path
        d="M11 4h5v5m0-5-6.5 6.5M8.5 5.5H5.25A1.25 1.25 0 0 0 4 6.75v8A1.25 1.25 0 0 0 5.25 16h8A1.25 1.25 0 0 0 14.5 14.75V11.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
      />
    </svg>
  );
}

export function DataroomReviewerView({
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
  const defaultSample = previewMode ? createSampleDataroomState(projectId, "in_review") : null;

  const [preset, setPreset] = useState<ReviewerPreset>("round1");
  const [status, setStatus] = useState<DataroomStatus>(
    initialData?.status ?? defaultSample?.status ?? "draft",
  );
  const [currentRound, setCurrentRound] = useState(
    initialData?.currentRound ?? defaultSample?.currentRound ?? 1,
  );
  const [driveFolderUrl, setDriveFolderUrl] = useState<string | null>(
    initialData?.driveFolderUrl ?? defaultSample?.driveFolderUrl ?? null,
  );
  const [files, setFiles] = useState<DataroomFileRecord[]>(
    initialData?.files ?? defaultSample?.files ?? [],
  );
  const [auditEvents, setAuditEvents] = useState<DataroomAuditEvent[]>(
    initialData?.auditEvents ?? defaultSample?.auditEvents ?? [],
  );
  const [applicantAdditionalFilesNote, setApplicantAdditionalFilesNote] = useState(
    initialData?.applicantAdditionalFilesNote ?? defaultSample?.applicantAdditionalFilesNote ?? "",
  );
  const [decisions, setDecisions] = useState<Record<string, FileReviewDecision>>(() =>
    initialDecisionsFor(initialData?.files ?? defaultSample?.files ?? []),
  );
  const [newRequests, setNewRequests] = useState<AdditionalFileRequestDraft[]>([]);
  const [generalNote, setGeneralNote] = useState(initialData?.reviewerGeneralNote ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [submittedNotice, setSubmittedNotice] = useState<{
    recipient: string;
    subject: string;
    body: string;
  } | null>(null);

  function loadPreset(nextPreset: ReviewerPreset) {
    setPreset(nextPreset);
    setNewRequests([]);
    setGeneralNote("");
    setSubmittedNotice(null);
    setSubmitError("");
    setConfirmation("");

    if (nextPreset === "round1") {
      const state = createSampleDataroomState(projectId, "in_review");
      setStatus(state.status);
      setCurrentRound(state.currentRound);
      setDriveFolderUrl(state.driveFolderUrl);
      setFiles(state.files);
      setAuditEvents(state.auditEvents);
      setApplicantAdditionalFilesNote("");
      setDecisions(initialDecisionsFor(state.files));
      return;
    }

    if (nextPreset === "round2") {
      const state = buildRound2ReviewPreset(projectId);
      setStatus(state.status);
      setCurrentRound(state.currentRound);
      setDriveFolderUrl(state.driveFolderUrl);
      setFiles(state.files);
      setAuditEvents(state.auditEvents);
      setApplicantAdditionalFilesNote(state.applicantAdditionalFilesNote);
      setDecisions(initialDecisionsFor(state.files));
      return;
    }

    const state = createSampleDataroomState(projectId, "approved");
    setStatus(state.status);
    setCurrentRound(state.currentRound);
    setDriveFolderUrl(state.driveFolderUrl);
    setFiles(state.files);
    setAuditEvents(state.auditEvents);
    setApplicantAdditionalFilesNote(state.applicantAdditionalFilesNote);
    setDecisions(initialDecisionsFor(state.files));
  }

  const activeFiles = getActiveReviewFiles(files, currentRound);
  const isLockedComplete = status !== "in_review";

  function setFileDecision(fileId: string, patch: Partial<FileReviewDecision>) {
    if (isLockedComplete || isSubmitting) return;
    setDecisions((current) => {
      const existing = current[fileId] ?? {
        status: "pending",
        reviewNote: "",
        replacementRequired: true,
      };
      return {
        ...current,
        [fileId]: { ...existing, ...patch },
      };
    });
  }

  function addFileRequestRow() {
    if (isLockedComplete || isSubmitting) return;
    setNewRequests((current) => [
      ...current,
      { id: `new-req-${Date.now()}-${current.length}`, title: "", reason: "" },
    ]);
  }

  function updateFileRequestRow(id: string, patch: Partial<AdditionalFileRequestDraft>) {
    setNewRequests((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function removeFileRequestRow(id: string) {
    setNewRequests((current) => current.filter((item) => item.id !== id));
  }

  const approvedCount = activeFiles.filter(
    (file) => file.lockedApproved || decisions[file.id]?.status === "approved",
  ).length;
  const rejectedCount = activeFiles.filter(
    (file) => !file.lockedApproved && decisions[file.id]?.status === "rejected",
  ).length;
  const pendingCount = activeFiles.length - approvedCount - rejectedCount;

  const canSubmit =
    !isLockedComplete &&
    !isSubmitting &&
    canReviewerSubmitReview(activeFiles, decisions, newRequests);
  const hasRejections = rejectedCount > 0 || newRequests.length > 0;

  async function handleSubmitReview() {
    if (!canSubmit) return;

    if (previewMode) {
      const updatedFiles = files.map((file) => {
        const d = decisions[file.id];
        if (!d || file.lockedApproved) return file;
        const isApproved = d.status === "approved";
        return {
          ...file,
          reviewStatus: d.status,
          reviewNote: d.status === "rejected" ? d.reviewNote.trim() : undefined,
          replacementRequired: d.replacementRequired,
          lockedApproved: isApproved,
        };
      });
      setFiles(updatedFiles);

      if (hasRejections) {
        const rejectedLines = activeFiles
          .filter((file) => !file.lockedApproved && decisions[file.id]?.status === "rejected")
          .map((file) => `- ${file.fileName}: ${decisions[file.id].reviewNote.trim()}`);
        const requestedLines = newRequests.map(
          (req) => `- [Missing file] ${req.title}: ${req.reason}`,
        );

        setStatus("needs_revision");
        setAuditEvents((current) => [
          ...current,
          {
            id: `evt-review-${Date.now()}`,
            round: currentRound,
            timestamp: "Just now",
            actor: "Board Reviewer",
            summary: `Round ${currentRound} reviewed: ${approvedCount} approved (locked), ${rejectedCount} rejected${newRequests.length > 0 ? `, ${newRequests.length} additional file(s) requested` : ""}`,
            detail: "Automated rejection feedback email queued for Applicant with re-upload link.",
          },
        ]);
        setSubmittedNotice({
          recipient: "applicant@partner-org.org",
          subject: `[PIP] Project ${projectId}: Action required — Document re-submission (Round ${currentRound})`,
          body: [
            "The Board reviewed your Dataroom and requested updates before approval:",
            ...rejectedLines,
            ...requestedLines,
            generalNote.trim() ? `\nGeneral note: ${generalNote.trim()}` : "",
            `\nRe-upload link: /protected/projects/${projectId}/dataroom`,
          ]
            .filter(Boolean)
            .join("\n"),
        });
      } else {
        setStatus("approved");
        setAuditEvents((current) => [
          ...current,
          {
            id: `evt-approve-${Date.now()}`,
            round: currentRound,
            timestamp: "Just now",
            actor: "Board Reviewer",
            summary: `Dataroom approved in Round ${currentRound} — all uploads permanently locked`,
            detail: "Automated approval email queued for Applicant.",
          },
        ]);
        setSubmittedNotice({
          recipient: "applicant@partner-org.org",
          subject: `[PIP] Project ${projectId}: Dataroom approved`,
          body: `All ${activeFiles.length} Dataroom documents passed review in Round ${currentRound}. Document uploads are now locked.`,
        });
      }
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");
    setConfirmation("");

    try {
      const payloadDecisions = activeFiles.map((file) => {
        if (file.lockedApproved) {
          return {
            fileId: file.id,
            status: "approved" as const,
            reviewNote: "",
            replacementRequired: true,
          };
        }
        const d = decisions[file.id];
        return {
          fileId: file.id,
          status: d.status,
          reviewNote: d.status === "rejected" ? d.reviewNote.trim() : "",
          replacementRequired: d.replacementRequired,
        };
      });

      const response = await fetch(`/api/projects/${projectId}/dataroom/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decisions: payloadDecisions,
          newFileRequests: newRequests.map((req) => ({
            title: req.title.trim(),
            reason: req.reason.trim(),
          })),
          generalNote: generalNote.trim() || undefined,
        }),
      });
      const result: { ok: boolean; dataroom?: DataroomStatePayload; error?: string } =
        await response.json().catch(() => ({ ok: false, error: "Could not submit review." }));

      if (!result.ok || !result.dataroom) {
        throw new Error(result.error ?? "Could not submit review.");
      }

      const next = result.dataroom;
      setStatus(next.status);
      setCurrentRound(next.currentRound);
      setDriveFolderUrl(next.driveFolderUrl);
      setFiles(next.files);
      setAuditEvents(next.auditEvents);
      setApplicantAdditionalFilesNote(next.applicantAdditionalFilesNote);
      setDecisions(initialDecisionsFor(next.files));
      setNewRequests([]);
      setGeneralNote(next.reviewerGeneralNote);
      setConfirmation(
        next.status === "approved"
          ? "Dataroom approved and uploads are now permanently locked. The applicant has been notified."
          : "Rejection feedback saved and the applicant has been notified to re-submit.",
      );
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Could not submit review.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const headerEyebrow = projectMeta
    ? `${projectMeta.reference} · DATAROOM CHECKLIST`
    : `PROJECT ${projectId} · BOARD CHECKLIST`;

  return (
    <main className="mx-auto min-h-screen w-[min(100%-40px,1080px)] pt-8 pb-12 max-[600px]:w-[min(100%-24px,500px)] max-[600px]:pt-4.5">
      <DataroomHeader
        projectId={projectId}
        mode="review"
        status={status}
        round={currentRound}
        previewMode={previewMode}
        canSwitchView={canSwitchView}
        showProjectLink={showProjectLink}
      />

      {previewMode && (
        <div
          className="mx-auto mb-4 flex w-[min(100%,760px)] flex-wrap items-center justify-between gap-2 rounded-[9px] border border-courgette bg-cucumber px-4 py-2.5"
          role="region"
          aria-label="UI preview state switcher"
        >
          <span className="text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
            UI Preview · Sample data
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "round1", label: "Round 1 review" },
                { key: "round2", label: "Round 2 re-upload review" },
                { key: "approved", label: "Approved · Locked" },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => loadPreset(item.key)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                  preset === item.key
                    ? "bg-grass text-gallifrey"
                    : "border border-grey-mid bg-gallifrey text-body hover:bg-grey-light"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <section
        className="mx-auto w-[min(100%,760px)] overflow-hidden rounded-[13px] border border-grey-mid bg-gallifrey px-9.5 pt-8.5 shadow-[0_18px_55px_rgb(28_53_87/8%),0_2px_7px_rgb(28_53_87/3%)] max-[600px]:px-5 max-[600px]:pt-6.25"
        aria-labelledby="review-page-title"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-[9px] font-bold tracking-[0.17em] text-grey-ink uppercase">
              {headerEyebrow}
            </p>
            <h1
              id="review-page-title"
              className="text-[clamp(24px,3vw,29px)] leading-[1.16] font-bold tracking-[-0.045em] text-body"
            >
              Review Dataroom files
            </h1>
            {projectMeta?.title && (
              <p className="mt-1 text-[12px] font-semibold text-grass-dark">{projectMeta.title}</p>
            )}
            <p className="mt-2.5 max-w-135 text-[13px] leading-[1.65] text-grey-ink max-[600px]:text-[12px]">
              Open each document in Google Drive to inspect it, then choose Approve or Reject in the
              checklist below. Rejections require a written explanation.
            </p>
          </div>
          {driveFolderUrl && (
            <a
              href={driveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-grey-mid bg-gallifrey px-3.5 py-2 text-[11px] font-semibold text-body transition-colors hover:border-grass hover:bg-cucumber"
            >
              Open Drive folder
              <ExternalLinkIcon />
            </a>
          )}
        </div>

        {status === "draft" && (
          <div
            className="mt-5 rounded-[9px] border border-grey-mid bg-grey-light px-4 py-3.5 text-[12px] text-grey-ink"
            role="status"
          >
            <strong className="font-semibold text-body">Waiting for submission:</strong> The
            applicant has not submitted Round {currentRound} documents for review yet. Controls will
            unlock once the Dataroom is submitted.
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <span className="rounded-md border border-grass/25 bg-cucumber px-2.5 py-1 text-[11px] font-semibold text-grass-dark">
            {approvedCount} approved
          </span>
          <span className="rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
            {rejectedCount} rejected
          </span>
          <span className="rounded-md border border-grey-mid bg-grey-light px-2.5 py-1 text-[11px] text-grey-ink">
            {pendingCount} pending decision
          </span>
        </div>

        {applicantAdditionalFilesNote && (
          <aside className="mt-5 rounded-[8px] border border-courgette bg-cucumber px-4 py-3">
            <p className="text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
              Applicant note on additional files (Round {currentRound})
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-body">
              {applicantAdditionalFilesNote}
            </p>
          </aside>
        )}

        <div className="mt-6 overflow-hidden rounded-[10px] border border-grey-mid bg-gallifrey">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-grey-mid bg-grey-light text-[11px] font-bold tracking-[0.06em] text-grey-ink uppercase">
                <th scope="col" className="px-5 py-3.5">
                  STEP
                </th>
                <th scope="col" className="w-44 border-l border-grey-mid px-5 py-3.5 text-center">
                  ACCEPT OR REJECT
                </th>
              </tr>
            </thead>
            <tbody>
              {activeFiles.length === 0 ? (
                <tr>
                  <td colSpan={2} className="px-5 py-8 text-center text-[12px] text-grey-ink">
                    No files have been uploaded to this Dataroom yet.
                  </td>
                </tr>
              ) : (
                activeFiles.map((file) => {
                  const decision = decisions[file.id] ?? {
                    status: "pending",
                    reviewNote: "",
                    replacementRequired: true,
                  };
                  const isApproved = file.lockedApproved || decision.status === "approved";
                  const isRejected = !file.lockedApproved && decision.status === "rejected";
                  const replacedOriginal = file.replacesFileId
                    ? files.find((item) => item.id === file.replacesFileId)
                    : undefined;

                  return (
                    <tr
                      key={file.id}
                      className={`border-b border-grey-mid last:border-b-0 ${
                        isRejected ? "bg-[#fff9f8]" : ""
                      }`}
                    >
                      <td className="px-5 py-4 align-top">
                        <div className="flex items-start gap-3">
                          <span className="mt-0.5 grid size-8 flex-none place-items-center rounded-[7px] border border-grey-mid bg-gallifrey text-grass">
                            <FileDocIcon className="size-4.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={file.driveWebViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-body underline decoration-grey-mid underline-offset-3 transition-colors hover:text-grass hover:decoration-grass"
                              >
                                {file.fileName}
                                <ExternalLinkIcon />
                              </a>
                              <span className="rounded-full bg-grey-light px-2 py-0.5 text-[10px] font-semibold text-grey-ink">
                                v{file.round}
                              </span>
                              {file.lockedApproved && (
                                <StatusBadge scope="dataroom" status="locked" />
                              )}
                            </div>
                            <p className="mt-1 text-[11px] text-grey-ink">
                              {formatBytes(file.fileSizeBytes)} · {file.folderLabel}
                              {replacedOriginal ? ` · Replaces ${replacedOriginal.fileName}` : ""}
                            </p>

                            {isRejected && (
                              <div className="mt-3">
                                <label className="block">
                                  <span className="mb-1 block text-[11px] font-semibold text-[#8c3830]">
                                    Reason for rejection <span aria-hidden="true">*</span>
                                  </span>
                                  <textarea
                                    value={decision.reviewNote}
                                    disabled={isLockedComplete || isSubmitting}
                                    onChange={(event) =>
                                      setFileDecision(file.id, { reviewNote: event.target.value })
                                    }
                                    rows={2}
                                    required
                                    placeholder="Explain what is missing, incorrect, or needs to be replaced."
                                    className="w-full resize-y rounded-[7px] border border-[#eab6b0] bg-gallifrey px-3 py-2 text-[12px] text-body outline-none placeholder:text-grey-ink focus:border-red-500 focus:ring-3 focus:ring-red-500/15 disabled:bg-grey-light"
                                  />
                                </label>
                                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[11px] text-grey-ink">
                                  <input
                                    type="checkbox"
                                    disabled={isLockedComplete || isSubmitting}
                                    checked={decision.replacementRequired}
                                    onChange={(event) =>
                                      setFileDecision(file.id, {
                                        replacementRequired: event.target.checked,
                                      })
                                    }
                                    className="size-3.5 accent-grass"
                                  />
                                  Replacement file required from applicant (uncheck for excess
                                  files)
                                </label>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="border-l border-grey-mid px-5 py-4 text-center align-middle">
                        {file.lockedApproved ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-grass-dark">
                            <ApproveCircleIcon active />
                            Locked
                          </span>
                        ) : (
                          <div
                            className="inline-flex items-center justify-center gap-4"
                            role="group"
                            aria-label={`Review decision for ${file.fileName}`}
                          >
                            <button
                              type="button"
                              disabled={isLockedComplete || isSubmitting}
                              aria-label={`Approve ${file.fileName}`}
                              aria-pressed={isApproved}
                              onClick={() => setFileDecision(file.id, { status: "approved" })}
                              className="grid size-9 cursor-pointer place-items-center rounded-full transition-colors hover:bg-cucumber focus-visible:outline-2 focus-visible:outline-grass disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <ApproveCircleIcon active={isApproved} />
                            </button>
                            <button
                              type="button"
                              disabled={isLockedComplete || isSubmitting}
                              aria-label={`Reject ${file.fileName}`}
                              aria-pressed={isRejected}
                              onClick={() => setFileDecision(file.id, { status: "rejected" })}
                              className="grid size-9 cursor-pointer place-items-center rounded-full transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-500 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <RejectCrossIcon active={isRejected} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-5 rounded-[9px] border border-grey-mid bg-grey-light/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[12px] font-bold text-body">Request additional missing files</h2>
              <p className="mt-0.5 text-[11px] text-grey-ink">
                Optional: ask the applicant to upload documents that were not included yet.
              </p>
            </div>
            <button
              type="button"
              disabled={isLockedComplete || isSubmitting}
              onClick={addFileRequestRow}
              className="cursor-pointer rounded-[6px] border border-grey-mid bg-gallifrey px-3 py-1.5 text-[11px] font-semibold text-body transition-colors hover:border-grass hover:bg-cucumber disabled:cursor-not-allowed disabled:opacity-50"
            >
              + Request file
            </button>
          </div>

          {newRequests.length > 0 && (
            <div className="mt-3 grid gap-2.5">
              {newRequests.map((req, index) => (
                <div
                  key={req.id}
                  className="grid gap-2 rounded-[8px] border border-grey-mid bg-gallifrey p-3 sm:grid-cols-[1fr_1.4fr_auto]"
                >
                  <input
                    type="text"
                    disabled={isLockedComplete || isSubmitting}
                    value={req.title}
                    onChange={(event) =>
                      updateFileRequestRow(req.id, { title: event.target.value })
                    }
                    placeholder={`Document name #${index + 1} (e.g. Board_Resolution.pdf)`}
                    aria-label={`Requested file title ${index + 1}`}
                    className="rounded-[6px] border border-grey-mid px-2.5 py-2 text-[12px] text-body outline-none focus:border-grass"
                  />
                  <input
                    type="text"
                    disabled={isLockedComplete || isSubmitting}
                    value={req.reason}
                    onChange={(event) =>
                      updateFileRequestRow(req.id, { reason: event.target.value })
                    }
                    placeholder="Why this document is required"
                    aria-label={`Requested file reason ${index + 1}`}
                    className="rounded-[6px] border border-grey-mid px-2.5 py-2 text-[12px] text-body outline-none focus:border-grass"
                  />
                  <button
                    type="button"
                    disabled={isLockedComplete || isSubmitting}
                    onClick={() => removeFileRequestRow(req.id)}
                    className="cursor-pointer rounded-[6px] px-2.5 py-1.5 text-[11px] font-semibold text-grey-ink hover:bg-grey-light hover:text-body disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <label className="mt-5 block">
          <span className="mb-1.5 block text-[11px] font-bold text-body">
            General review note (optional)
          </span>
          <textarea
            rows={2}
            disabled={isLockedComplete || isSubmitting}
            value={generalNote}
            onChange={(event) => setGeneralNote(event.target.value)}
            placeholder="Optional summary guidance sent alongside file-level decisions."
            className="w-full resize-y rounded-[8px] border border-grey-mid bg-gallifrey px-3 py-2.5 text-[12px] text-body outline-none placeholder:text-grey-ink focus:border-grass disabled:bg-grey-light"
          />
        </label>

        {submitError && (
          <div
            className="mt-4 rounded-[8px] border border-[#f2d4d0] bg-[#fff8f7] px-4 py-3 text-[12px] text-[#8c3830]"
            role="alert"
          >
            {submitError}
          </div>
        )}

        {confirmation && (
          <div
            className="mt-4 rounded-[8px] border border-courgette bg-cucumber px-4 py-3 text-[12px] font-medium text-grass-dark"
            role="status"
          >
            {confirmation}
          </div>
        )}

        {previewMode && submittedNotice && (
          <EmailNotificationNotice
            recipient={submittedNotice.recipient}
            subject={submittedNotice.subject}
            body={submittedNotice.body}
          />
        )}

        <footer className="-mx-9.5 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-grey-mid bg-gallifrey px-9.5 py-4 max-[600px]:-mx-5 max-[600px]:px-5">
          <p className="text-[11px] text-grey-ink">
            {isLockedComplete
              ? status === "approved"
                ? "Dataroom approved. File uploads are locked."
                : status === "draft"
                  ? "Waiting for applicant to submit Round " + currentRound + "."
                  : "Rejection feedback recorded. Waiting for applicant re-submission."
              : pendingCount > 0
                ? `Mark ${pendingCount} remaining ${pendingCount === 1 ? "file" : "files"} to complete review.`
                : hasRejections
                  ? "Submitting will notify the applicant and unlock Round " +
                    (currentRound + 1) +
                    "."
                  : "All files approved. Submitting will approve the Dataroom and lock uploads."}
          </p>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={handleSubmitReview}
            className={`inline-flex min-h-9.5 cursor-pointer items-center justify-center gap-3 rounded-[6px] border px-4 text-[11px] font-semibold transition duration-150 disabled:cursor-not-allowed disabled:border-grey-mid disabled:bg-grey-light disabled:text-grey-ink ${
              hasRejections
                ? "border-red-600 bg-red-600 text-white enabled:hover:bg-red-700"
                : "border-grass bg-grass text-gallifrey enabled:hover:border-grass-mid enabled:hover:bg-grass-mid"
            }`}
          >
            {isSubmitting
              ? "Submitting…"
              : hasRejections
                ? "Reject & Request Re-submission"
                : "Approve Dataroom & Lock Uploads"}
            <span className="text-[15px] leading-none font-normal" aria-hidden="true">
              →
            </span>
          </button>
        </footer>
      </section>

      <div className="mx-auto w-[min(100%,760px)]">
        <AuditTrailCard events={auditEvents} />
      </div>

      <p className="mt-4.25 text-center text-[10px] text-grey-ink">
        E-ducare · Project file review portal
      </p>
    </main>
  );
}
