export type DataroomStatus = "draft" | "in_review" | "needs_revision" | "approved";

export type FileReviewStatus = "pending" | "approved" | "rejected";

export type DataroomFileRecord = {
  id: string;
  fileName: string;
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

export function formatDriveFolderLabel(projectId: string, round: number) {
  if (round <= 1) return "Documentation";
  return `Documentation / Project ${projectId}-v${round}`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Returns rejected files (that require a replacement) and open missing-file requests
 * which have not yet been fulfilled by an upload in `currentRound`.
 */
export function getUnresolvedTargets(
  files: DataroomFileRecord[],
  fileRequests: DataroomFileRequest[],
  currentRound: number,
) {
  const replacedIds = new Set(
    files
      .filter((file) => file.round === currentRound && file.replacesFileId)
      .map((f) => f.replacesFileId),
  );
  const fulfilledRequestIds = new Set(
    files
      .filter((file) => file.round === currentRound && file.fulfillsRequestId)
      .map((f) => f.fulfillsRequestId),
  );

  const pendingReplacements = files.filter(
    (file) =>
      file.reviewStatus === "rejected" &&
      file.replacementRequired &&
      file.round < currentRound &&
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
) {
  if (status === "in_review" || status === "approved") return false;
  if (status === "draft") return files.length > 0;

  const { pendingReplacements, pendingRequests } = getUnresolvedTargets(
    files,
    fileRequests,
    currentRound,
  );
  return pendingReplacements.length === 0 && pendingRequests.length === 0;
}

export function isFileSuperseded(file: DataroomFileRecord, allFiles: DataroomFileRecord[]) {
  return allFiles.some((other) => other.replacesFileId === file.id);
}

/**
 * Active files on the review checklist: excludes historical files already superseded
 * by a newer version in a subsequent round.
 */
export function getActiveReviewFiles(files: DataroomFileRecord[]) {
  return files.filter((file) => !isFileSuperseded(file, files));
}

export function canReviewerSubmitReview(
  activeFiles: DataroomFileRecord[],
  decisions: Record<string, FileReviewDecision>,
  newRequests: AdditionalFileRequestDraft[],
) {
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
