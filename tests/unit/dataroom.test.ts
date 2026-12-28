import { describe, expect, it } from "vitest";
import {
  canApplicantSubmitDataroom,
  canReviewerSubmitReview,
  createSampleDataroomState,
  formatDriveFolderLabel,
  getActiveReviewFiles,
  getUnresolvedTargets,
  isFileSuperseded,
  isReviewerEmail,
  type DataroomFileRecord,
  type FileReviewDecision,
} from "@/lib/dataroom";

describe("formatDriveFolderLabel", () => {
  it("uses Documentation for round 1 and {project}-vN subfolder for round 2+", () => {
    expect(formatDriveFolderLabel("proj-1", 1)).toBe("Documentation");
    expect(formatDriveFolderLabel("proj-1", 2)).toBe("Documentation / Project proj-1-v2");
    expect(formatDriveFolderLabel("proj-1", 3)).toBe("Documentation / Project proj-1-v3");
    expect(formatDriveFolderLabel("INF-2026-014", 2)).toBe("Documentation / INF-2026-014-v2");
  });
});

describe("isReviewerEmail", () => {
  it("authorizes DATAROOM_REVIEWER_EMAIL entries, or the default reviewer when unset", () => {
    expect(isReviewerEmail("dataroom_reviewer@e-ducare.org")).toBe(true);
    expect(isReviewerEmail("DATAROOM_REVIEWER@E-DUCARE.ORG", "")).toBe(true);
    expect(isReviewerEmail("someone@e-ducare.org")).toBe(false);
    expect(isReviewerEmail("partner@other.org")).toBe(false);
    expect(isReviewerEmail("partner@other.org", "partner@other.org")).toBe(true);
    expect(isReviewerEmail("auditor@external.org", "a@b.org, auditor@external.org")).toBe(true);
    expect(isReviewerEmail("", "partner@other.org")).toBe(false);
  });
});

describe("canApplicantSubmitDataroom", () => {
  it("gates draft submissions on at least one file", () => {
    const empty = createSampleDataroomState("proj-1", "draft");
    expect(canApplicantSubmitDataroom("draft", empty.files, empty.fileRequests, 1)).toBe(false);

    const withFile = createSampleDataroomState("proj-1", "in_review").files.slice(0, 1);
    expect(canApplicantSubmitDataroom("draft", withFile, [], 1)).toBe(true);
  });

  it("disables submission while in_review or approved", () => {
    const approved = createSampleDataroomState("proj-1", "approved");
    expect(canApplicantSubmitDataroom("approved", approved.files, approved.fileRequests, 2)).toBe(
      false,
    );
    expect(canApplicantSubmitDataroom("in_review", approved.files, approved.fileRequests, 2)).toBe(
      false,
    );
  });

  it("blocks re-submission until all required replacements and open requests are uploaded", () => {
    const revision = createSampleDataroomState("proj-1", "needs_revision");
    expect(
      canApplicantSubmitDataroom("needs_revision", revision.files, revision.fileRequests, 2),
    ).toBe(false);

    const resolvedFiles: DataroomFileRecord[] = [
      ...revision.files,
      {
        id: "r2-budget",
        fileName: "Budget_v2.xlsx",
        fileSizeBytes: 1000,
        round: 2,
        folderLabel: formatDriveFolderLabel("proj-1", 2),
        driveWebViewLink: "https://example.com/1",
        uploadedAt: "now",
        reviewStatus: "pending",
        replacementRequired: true,
        lockedApproved: false,
        replacesFileId: "file-v1-budget",
      },
      {
        id: "r2-quote",
        fileName: "Quote_v2.pdf",
        fileSizeBytes: 1000,
        round: 2,
        folderLabel: formatDriveFolderLabel("proj-1", 2),
        driveWebViewLink: "https://example.com/2",
        uploadedAt: "now",
        reviewStatus: "pending",
        replacementRequired: true,
        lockedApproved: false,
        replacesFileId: "file-v1-quote",
      },
      {
        id: "r2-req",
        fileName: "Clearance.pdf",
        fileSizeBytes: 1000,
        round: 2,
        folderLabel: formatDriveFolderLabel("proj-1", 2),
        driveWebViewLink: "https://example.com/3",
        uploadedAt: "now",
        reviewStatus: "pending",
        replacementRequired: true,
        lockedApproved: false,
        fulfillsRequestId: "req-1",
      },
    ];

    expect(
      getUnresolvedTargets(resolvedFiles, revision.fileRequests, 2).pendingReplacements,
    ).toHaveLength(0);
    expect(
      canApplicantSubmitDataroom("needs_revision", resolvedFiles, revision.fileRequests, 2),
    ).toBe(true);
  });

  it("allows re-submission without replacing an excess file rejected with replacementRequired=false", () => {
    const files: DataroomFileRecord[] = [
      {
        id: "v1-ok",
        fileName: "Site_Plan.pdf",
        fileSizeBytes: 500,
        round: 1,
        folderLabel: "Documentation",
        driveWebViewLink: "https://example.com/ok",
        uploadedAt: "now",
        reviewStatus: "approved",
        replacementRequired: true,
        lockedApproved: true,
      },
      {
        id: "v1-excess",
        fileName: "Unneeded_Draft.pdf",
        fileSizeBytes: 500,
        round: 1,
        folderLabel: "Documentation",
        driveWebViewLink: "https://example.com/excess",
        uploadedAt: "now",
        reviewStatus: "rejected",
        reviewNote: "Duplicate draft not required.",
        replacementRequired: false,
        lockedApproved: false,
      },
    ];

    expect(canApplicantSubmitDataroom("needs_revision", files, [], 2)).toBe(true);
  });
});

describe("getActiveReviewFiles & canReviewerSubmitReview", () => {
  it("requires every active file to be decided and every rejection to have an explanation", () => {
    const state = createSampleDataroomState("proj-1", "in_review");
    const active = getActiveReviewFiles(state.files, 1);
    const decisions: Record<string, FileReviewDecision> = {
      [active[0].id]: { status: "approved", reviewNote: "", replacementRequired: true },
      [active[1].id]: { status: "rejected", reviewNote: "   ", replacementRequired: true },
      [active[2].id]: { status: "approved", reviewNote: "", replacementRequired: true },
    };

    expect(canReviewerSubmitReview(active, decisions, [])).toBe(false);

    decisions[active[1].id].reviewNote = "Missing signature on page 2.";
    expect(canReviewerSubmitReview(active, decisions, [])).toBe(true);

    // Rejects incomplete missing-file request rows
    expect(
      canReviewerSubmitReview(active, decisions, [{ id: "1", title: "Permit.pdf", reason: "  " }]),
    ).toBe(false);
  });

  it("hides superseded round 1 files from active review checklist", () => {
    const approved = createSampleDataroomState("proj-1", "approved");
    const active = getActiveReviewFiles(approved.files, 2);
    expect(active.some((file) => file.id === "file-v1-budget")).toBe(false);
    expect(active.some((file) => file.id === "file-v2-budget")).toBe(true);
  });

  it("excludes prior-round excess files (replacementRequired=false) so round 2 can be approved without looping", () => {
    const files: DataroomFileRecord[] = [
      {
        id: "v1-approved",
        fileName: "Budget.xlsx",
        fileSizeBytes: 1200,
        round: 1,
        folderLabel: "Documentation",
        driveWebViewLink: "https://example.com/a",
        uploadedAt: "now",
        reviewStatus: "approved",
        replacementRequired: true,
        lockedApproved: true,
      },
      {
        id: "v1-excess",
        fileName: "Accidental_Photo.png",
        fileSizeBytes: 800,
        round: 1,
        folderLabel: "Documentation",
        driveWebViewLink: "https://example.com/b",
        uploadedAt: "now",
        reviewStatus: "rejected",
        reviewNote: "Not needed for this project.",
        replacementRequired: false,
        lockedApproved: false,
      },
      {
        id: "v2-extra",
        fileName: "Signed_Clearance.pdf",
        fileSizeBytes: 900,
        round: 2,
        folderLabel: "Documentation / Project proj-1-v2",
        driveWebViewLink: "https://example.com/c",
        uploadedAt: "now",
        reviewStatus: "pending",
        replacementRequired: true,
        lockedApproved: false,
      },
    ];

    const round2Active = getActiveReviewFiles(files, 2);
    expect(round2Active.map((f) => f.id)).toEqual(["v1-approved", "v2-extra"]);
    expect(
      canReviewerSubmitReview(
        round2Active,
        {
          "v1-approved": { status: "approved", reviewNote: "", replacementRequired: true },
          "v2-extra": { status: "approved", reviewNote: "", replacementRequired: true },
        },
        [],
      ),
    ).toBe(true);
  });

  it("hides earlier same-round replacements marked with supersededBy so replacing twice creates only one active file", () => {
    const files: DataroomFileRecord[] = [
      {
        id: "v1-quote",
        fileName: "Quote_v1.pdf",
        fileSizeBytes: 500,
        round: 1,
        folderLabel: "Documentation",
        driveWebViewLink: "https://example.com/1",
        uploadedAt: "now",
        reviewStatus: "rejected",
        reviewNote: "Expired",
        replacementRequired: true,
        lockedApproved: false,
      },
      {
        id: "v2-quote-attempt-1",
        fileName: "Quote_v2_wrong.pdf",
        fileSizeBytes: 510,
        round: 2,
        folderLabel: "Documentation / Project proj-1-v2",
        driveWebViewLink: "https://example.com/2",
        uploadedAt: "now",
        reviewStatus: "pending",
        replacementRequired: true,
        lockedApproved: false,
        replacesFileId: "v1-quote",
        supersededBy: "v2-quote-attempt-2",
      },
      {
        id: "v2-quote-attempt-2",
        fileName: "Quote_v2_final.pdf",
        fileSizeBytes: 520,
        round: 2,
        folderLabel: "Documentation / Project proj-1-v2",
        driveWebViewLink: "https://example.com/3",
        uploadedAt: "now",
        reviewStatus: "pending",
        replacementRequired: true,
        lockedApproved: false,
        replacesFileId: "v1-quote",
      },
    ];

    expect(isFileSuperseded(files[0], files)).toBe(true);
    expect(isFileSuperseded(files[1], files)).toBe(true);
    expect(isFileSuperseded(files[2], files)).toBe(false);
    expect(getActiveReviewFiles(files, 2).map((f) => f.id)).toEqual(["v2-quote-attempt-2"]);
  });
});
