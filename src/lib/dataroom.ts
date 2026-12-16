export type DataroomStatus = "draft" | "in_review" | "needs_revision" | "approved";

export type FileReviewStatus = "pending" | "approved" | "rejected";

export type DataroomFileRecord = {
  id: string;
  driveFileId?: string;
  driveFolderId?: string;
  fileName: string;
  mimeType?: string;
  fileSizeBytes: number;
  round: number;
  folderLabel: string;
  driveWebViewLink: string;
  uploadedAt: string;
  reviewStatus: FileReviewStatus;
  reviewNote?: string;
  replacementRequired: boolean;
  lockedApproved: boolean;
  replacesFileId?: string;
  fulfillsRequestId?: string;
  supersededBy?: string;
};

export type DataroomFileRequest = {
  id: string;
  round: number;
  title: string;
  reason: string;
  status: "open" | "fulfilled";
};

export type DataroomAuditEvent = {
  id: string;
  round: number;
  timestamp: string;
  actor: string;
  summary: string;
  detail?: string;
};

export type DataroomStatePayload = {
  projectId: string;
  status: DataroomStatus;
  currentRound: number;
  driveProjectFolderId: string | null;
  driveDocsFolderId: string | null;
  driveFolderUrl: string | null;
  reviewerGeneralNote: string;
  applicantAdditionalFilesNote: string;
  files: DataroomFileRecord[];
  fileRequests: DataroomFileRequest[];
  auditEvents: DataroomAuditEvent[];
};

export type FileReviewDecision = {
  status: FileReviewStatus;
  reviewNote: string;
  replacementRequired: boolean;
};

export type AdditionalFileRequestDraft = {
  id: string;
  title: string;
  reason: string;
};

export const REVIEWER_EMAIL = "dataroom_reviewer@e-ducare.org";

export function getProjectDisplayLabel(project: {
  id: string;
  referenceCode?: string | null;
  title?: string | null;
}): string {
  const ref = project.referenceCode?.trim();
  if (ref) return ref;
  const title = project.title?.trim();
  if (title) return title;
  return `Project ${project.id.length > 16 ? project.id.slice(0, 8) : project.id}`;
}

export function formatDriveFolderLabel(projectIdOrLabel: string, round: number): string {
  if (round <= 1) return "Documentation";
  const trimmed = projectIdOrLabel.trim();
  const display =
    trimmed.startsWith("Project ") || /\s/.test(trimmed) || /^[A-Z]{2,}-/.test(trimmed)
      ? trimmed
      : `Project ${trimmed}`;
  return `Documentation / ${display}-v${round}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isReviewerEmail(
  email: string | null | undefined,
  configuredReviewerEmail?: string | null,
): boolean {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized || !normalized.includes("@")) return false;
  if (normalized.endsWith("@e-ducare.org")) return true;

  const configuredList = (configuredReviewerEmail ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return configuredList.includes(normalized);
}

/**
 * Returns true when a file has been explicitly superseded by a newer same-round upload
 * (`supersededBy`) or replaced by a non-superseded file in a subsequent round (`replacesFileId`).
 */
export function isFileSuperseded(
  file: DataroomFileRecord,
  allFiles: DataroomFileRecord[],
): boolean {
  if (file.supersededBy) return true;
  return allFiles.some((other) => !other.supersededBy && other.replacesFileId === file.id);
}

/**
 * Returns rejected files (that require a replacement) and open missing-file requests
 * which have not yet been fulfilled by a non-superseded upload in `currentRound`.
 */
export function getUnresolvedTargets(
  files: DataroomFileRecord[],
  fileRequests: DataroomFileRequest[],
  currentRound: number,
) {
  const currentRoundActive = files.filter(
    (file) => file.round === currentRound && !file.supersededBy,
  );
  const replacedIds = new Set(
    currentRoundActive.filter((file) => file.replacesFileId).map((f) => f.replacesFileId),
  );
  const fulfilledRequestIds = new Set(
    currentRoundActive.filter((file) => file.fulfillsRequestId).map((f) => f.fulfillsRequestId),
  );

  const pendingReplacements = files.filter(
    (file) =>
      !file.supersededBy &&
      file.reviewStatus === "rejected" &&
      file.replacementRequired &&
      file.round < currentRound &&
      !isFileSuperseded(file, files) &&
      !replacedIds.has(file.id),
  );

  const pendingRequests = fileRequests.filter(
    (request) => request.status === "open" && !fulfilledRequestIds.has(request.id),
  );

  return { pendingReplacements, pendingRequests };
}

export function canApplicantSubmitDataroom(
  status: DataroomStatus,
  files: DataroomFileRecord[],
  fileRequests: DataroomFileRequest[],
  currentRound: number,
): boolean {
  if (status === "in_review" || status === "approved") return false;
  const activeFiles = files.filter((file) => !file.supersededBy);
  if (status === "draft") return activeFiles.length > 0;

  const { pendingReplacements, pendingRequests } = getUnresolvedTargets(
    files,
    fileRequests,
    currentRound,
  );
  return pendingReplacements.length === 0 && pendingRequests.length === 0;
}

/**
 * Active files on the review checklist:
 * - excludes historical files superseded by a newer replacement (`replacesFileId` or `supersededBy`)
 * - when `currentRound` is provided, excludes prior-round rejected excess files
 *   (`replacementRequired === false`) so dismissed excess files do not cause an infinite rejection loop.
 */
export function getActiveReviewFiles(
  files: DataroomFileRecord[],
  currentRound?: number,
): DataroomFileRecord[] {
  return files.filter((file) => {
    if (isFileSuperseded(file, files)) return false;
    if (
      currentRound !== undefined &&
      file.round < currentRound &&
      file.reviewStatus === "rejected" &&
      !file.replacementRequired
    ) {
      return false;
    }
    return true;
  });
}

export function canReviewerSubmitReview(
  activeFiles: DataroomFileRecord[],
  decisions: Record<string, FileReviewDecision>,
  newRequests: AdditionalFileRequestDraft[],
): boolean {
  if (activeFiles.length === 0) return false;

  for (const file of activeFiles) {
    if (file.lockedApproved) continue;
    const decision = decisions[file.id];
    if (!decision || decision.status === "pending") return false;
    if (decision.status === "rejected" && decision.reviewNote.trim().length === 0) return false;
  }

  for (const req of newRequests) {
    if (req.title.trim().length === 0 || req.reason.trim().length === 0) return false;
  }

  return true;
}

export function createSampleDataroomState(projectId: string, stage: DataroomStatus) {
  const driveBase = "https://drive.google.com/drive/folders/sample-project-folder";

  if (stage === "draft") {
    return {
      status: "draft" as DataroomStatus,
      currentRound: 1,
      driveFolderUrl: driveBase,
      reviewerGeneralNote: "",
      applicantAdditionalFilesNote: "",
      files: [] as DataroomFileRecord[],
      fileRequests: [] as DataroomFileRequest[],
      auditEvents: [] as DataroomAuditEvent[],
    };
  }

  if (stage === "in_review") {
    return {
      status: "in_review" as DataroomStatus,
      currentRound: 1,
      driveFolderUrl: driveBase,
      reviewerGeneralNote: "",
      applicantAdditionalFilesNote: "",
      files: [
        {
          id: "file-v1-budget",
          fileName: "Budget_Summary_2026.xlsx",
          fileSizeBytes: 245_760,
          round: 1,
          folderLabel: formatDriveFolderLabel(projectId, 1),
          driveWebViewLink: "https://drive.google.com/file/d/sample-budget/view",
          uploadedAt: "2026-12-07 09:15",
          reviewStatus: "pending",
          replacementRequired: true,
          lockedApproved: false,
        },
        {
          id: "file-v1-site",
          fileName: "Site_Layout_Plan.pdf",
          fileSizeBytes: 1_420_000,
          round: 1,
          folderLabel: formatDriveFolderLabel(projectId, 1),
          driveWebViewLink: "https://drive.google.com/file/d/sample-site/view",
          uploadedAt: "2026-12-07 09:16",
          reviewStatus: "pending",
          replacementRequired: true,
          lockedApproved: false,
        },
        {
          id: "file-v1-quote",
          fileName: "Supplier_Quote_01.pdf",
          fileSizeBytes: 612_400,
          round: 1,
          folderLabel: formatDriveFolderLabel(projectId, 1),
          driveWebViewLink: "https://drive.google.com/file/d/sample-quote/view",
          uploadedAt: "2026-12-07 09:17",
          reviewStatus: "pending",
          replacementRequired: true,
          lockedApproved: false,
        },
      ] satisfies DataroomFileRecord[],
      fileRequests: [] as DataroomFileRequest[],
      auditEvents: [
        {
          id: "evt-1",
          round: 1,
          timestamp: "2026-12-07 09:18",
          actor: "Applicant",
          summary: "Submitted Round 1 Dataroom (3 files) for Board review",
          detail: `Automated email sent to ${REVIEWER_EMAIL}`,
        },
      ] satisfies DataroomAuditEvent[],
    };
  }

  if (stage === "needs_revision") {
    return {
      status: "needs_revision" as DataroomStatus,
      currentRound: 2,
      driveFolderUrl: driveBase,
      reviewerGeneralNote:
        "Please upload updated versions to the Round 2 folder and attach the signed municipal clearance.",
      applicantAdditionalFilesNote: "",
      files: [
        {
          id: "file-v1-site",
          fileName: "Site_Layout_Plan.pdf",
          fileSizeBytes: 1_420_000,
          round: 1,
          folderLabel: formatDriveFolderLabel(projectId, 1),
          driveWebViewLink: "https://drive.google.com/file/d/sample-site/view",
          uploadedAt: "2026-12-07 09:16",
          reviewStatus: "approved",
          replacementRequired: true,
          lockedApproved: true,
        },
        {
          id: "file-v1-budget",
          fileName: "Budget_Summary_2026.xlsx",
          fileSizeBytes: 245_760,
          round: 1,
          folderLabel: formatDriveFolderLabel(projectId, 1),
          driveWebViewLink: "https://drive.google.com/file/d/sample-budget/view",
          uploadedAt: "2026-12-07 09:15",
          reviewStatus: "rejected",
          reviewNote:
            "Missing Q3 maintenance contingency breakdown and unit cost totals do not match the project request.",
          replacementRequired: true,
          lockedApproved: false,
        },
        {
          id: "file-v1-quote",
          fileName: "Supplier_Quote_01.pdf",
          fileSizeBytes: 612_400,
          round: 1,
          folderLabel: formatDriveFolderLabel(projectId, 1),
          driveWebViewLink: "https://drive.google.com/file/d/sample-quote/view",
          uploadedAt: "2026-12-07 09:17",
          reviewStatus: "rejected",
          reviewNote:
            "Quote validity expired last month. Please upload a current dated quotation from the supplier.",
          replacementRequired: true,
          lockedApproved: false,
        },
      ] satisfies DataroomFileRecord[],
      fileRequests: [
        {
          id: "req-1",
          round: 1,
          title: "Signed_Compliance_Clearance.pdf",
          reason:
            "Additional file required: signed local authority clearance is missing from Round 1.",
          status: "open",
        },
      ] satisfies DataroomFileRequest[],
      auditEvents: [
        {
          id: "evt-1",
          round: 1,
          timestamp: "2026-12-07 09:18",
          actor: "Applicant",
          summary: "Submitted Round 1 Dataroom (3 files) for Board review",
          detail: `Automated email sent to ${REVIEWER_EMAIL}`,
        },
        {
          id: "evt-2",
          round: 1,
          timestamp: "2026-12-08 11:40",
          actor: "Board Reviewer",
          summary: "Round 1 reviewed: 1 approved (locked), 2 rejected, 1 additional file requested",
          detail: "Automated rejection feedback email sent to Applicant with re-submission link.",
        },
      ] satisfies DataroomAuditEvent[],
    };
  }

  // approved
  return {
    status: "approved" as DataroomStatus,
    currentRound: 2,
    driveFolderUrl: driveBase,
    reviewerGeneralNote: "All documents verified and approved by the Board.",
    applicantAdditionalFilesNote:
      "Included an updated installation schedule PDF alongside the revised supplier quote.",
    files: [
      {
        id: "file-v1-site",
        fileName: "Site_Layout_Plan.pdf",
        fileSizeBytes: 1_420_000,
        round: 1,
        folderLabel: formatDriveFolderLabel(projectId, 1),
        driveWebViewLink: "https://drive.google.com/file/d/sample-site/view",
        uploadedAt: "2026-12-07 09:16",
        reviewStatus: "approved",
        replacementRequired: true,
        lockedApproved: true,
      },
      {
        id: "file-v1-budget",
        fileName: "Budget_Summary_2026.xlsx",
        fileSizeBytes: 245_760,
        round: 1,
        folderLabel: formatDriveFolderLabel(projectId, 1),
        driveWebViewLink: "https://drive.google.com/file/d/sample-budget/view",
        uploadedAt: "2026-12-07 09:15",
        reviewStatus: "rejected",
        reviewNote:
          "Missing Q3 maintenance contingency breakdown and unit cost totals do not match the project request.",
        replacementRequired: true,
        lockedApproved: false,
      },
      {
        id: "file-v2-budget",
        fileName: "Budget_Summary_2026_v2.xlsx",
        fileSizeBytes: 268_120,
        round: 2,
        folderLabel: formatDriveFolderLabel(projectId, 2),
        driveWebViewLink: "https://drive.google.com/file/d/sample-budget-v2/view",
        uploadedAt: "2026-12-09 14:10",
        reviewStatus: "approved",
        replacementRequired: true,
        lockedApproved: true,
        replacesFileId: "file-v1-budget",
      },
      {
        id: "file-v1-quote",
        fileName: "Supplier_Quote_01.pdf",
        fileSizeBytes: 612_400,
        round: 1,
        folderLabel: formatDriveFolderLabel(projectId, 1),
        driveWebViewLink: "https://drive.google.com/file/d/sample-quote/view",
        uploadedAt: "2026-12-07 09:17",
        reviewStatus: "rejected",
        reviewNote: "Quote validity expired last month.",
        replacementRequired: true,
        lockedApproved: false,
      },
      {
        id: "file-v2-quote",
        fileName: "Supplier_Quote_01_Updated.pdf",
        fileSizeBytes: 640_900,
        round: 2,
        folderLabel: formatDriveFolderLabel(projectId, 2),
        driveWebViewLink: "https://drive.google.com/file/d/sample-quote-v2/view",
        uploadedAt: "2026-12-09 14:11",
        reviewStatus: "approved",
        replacementRequired: true,
        lockedApproved: true,
        replacesFileId: "file-v1-quote",
      },
      {
        id: "file-v2-clearance",
        fileName: "Signed_Compliance_Clearance.pdf",
        fileSizeBytes: 512_000,
        round: 2,
        folderLabel: formatDriveFolderLabel(projectId, 2),
        driveWebViewLink: "https://drive.google.com/file/d/sample-clearance/view",
        uploadedAt: "2026-12-09 14:12",
        reviewStatus: "approved",
        replacementRequired: true,
        lockedApproved: true,
        fulfillsRequestId: "req-1",
      },
    ] satisfies DataroomFileRecord[],
    fileRequests: [
      {
        id: "req-1",
        round: 1,
        title: "Signed_Compliance_Clearance.pdf",
        reason:
          "Additional file required: signed local authority clearance is missing from Round 1.",
        status: "fulfilled",
      },
    ] satisfies DataroomFileRequest[],
    auditEvents: [
      {
        id: "evt-1",
        round: 1,
        timestamp: "2026-12-07 09:18",
        actor: "Applicant",
        summary: "Submitted Round 1 Dataroom (3 files) for Board review",
      },
      {
        id: "evt-2",
        round: 1,
        timestamp: "2026-12-08 11:40",
        actor: "Board Reviewer",
        summary: "Round 1 reviewed: 1 approved (locked), 2 rejected, 1 additional file requested",
      },
      {
        id: "evt-3",
        round: 2,
        timestamp: "2026-12-09 14:13",
        actor: "Applicant",
        summary: `Re-uploaded 3 files to Project ${projectId}-v2 and submitted Round 2`,
      },
      {
        id: "evt-4",
        round: 2,
        timestamp: "2026-12-10 10:05",
        actor: "Board Reviewer",
        summary: "Dataroom approved — all uploads permanently locked",
        detail: "Automated approval email sent to Applicant.",
      },
    ] satisfies DataroomAuditEvent[],
  };
}
