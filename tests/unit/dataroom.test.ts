import { describe, expect, it } from "vitest";
import {
  canApplicantSubmitDataroom,
  canReviewerSubmitReview,
  createSampleDataroomState,
  formatDriveFolderLabel,
  getActiveReviewFiles,
  getUnresolvedTargets,
  type DataroomFileRecord,
  type FileReviewDecision,
} from "@/app/protected/projects/[id]/_components/dataroom-types";

describe("formatDriveFolderLabel", () => {
  it("uses Documentation for round 1 and {project}-vN subfolder for round 2+", () => {
    expect(formatDriveFolderLabel("proj-1", 1)).toBe("Documentation");
    expect(formatDriveFolderLabel("proj-1", 2)).toBe("Documentation / Project proj-1-v2");
    expect(formatDriveFolderLabel("proj-1", 3)).toBe("Documentation / Project proj-1-v3");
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
});

describe("canReviewerSubmitReview", () => {
  it("requires every active file to be decided and every rejection to have an explanation", () => {
    const state = createSampleDataroomState("proj-1", "in_review");
    const active = getActiveReviewFiles(state.files);
    const decisions: Record<string, FileReviewDecision> = {
      [active[0].id]: { status: "approved", reviewNote: "", replacementRequired: true },
      [active[1].id]: { status: "rejected", reviewNote: "   ", replacementRequired: true },
      [active[2].id]: { status: "approved", reviewNote: "", replacementRequired: true },
    };

    expect(canReviewerSubmitReview(active, decisions, [])).toBe(false);

    decisions[active[1].id].reviewNote = "Missing signature on page 2.";
    expect(canReviewerSubmitReview(active, decisions, [])).toBe(true);
  });

  it("hides superseded round 1 files from active review checklist", () => {
    const approved = createSampleDataroomState("proj-1", "approved");
    const active = getActiveReviewFiles(approved.files);
    expect(active.some((file) => file.id === "file-v1-budget")).toBe(false);
    expect(active.some((file) => file.id === "file-v2-budget")).toBe(true);
  });
});
