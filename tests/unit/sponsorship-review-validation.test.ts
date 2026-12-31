import { describe, expect, it } from "vitest";
import {
  validateSponsorshipReviewDraft,
  validateSponsorshipReviewSubmission,
  validateSponsorshipRevision,
  type SponsorshipHeaderFieldKey,
} from "@/lib/project-validation";

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const APPROVED_NARRATIVE_DECISIONS = {
  situation: { status: "approved", feedback: "" },
  risk: { status: "approved", feedback: "" },
  goal: { status: "approved", feedback: "" },
  mission: { status: "approved", feedback: "" },
  change: { status: "approved", feedback: "" },
  sustainability: { status: "approved", feedback: "" },
};

describe("validateSponsorshipReviewSubmission", () => {
  it("approves when all header fields and student rows are approved", () => {
    const result = validateSponsorshipReviewSubmission(
      {
        headerDecisions: {
          title: { status: "approved", feedback: "" },
          location: { status: "approved", feedback: "" },
          projectDurationMonths: { status: "approved", feedback: "" },
          ...APPROVED_NARRATIVE_DECISIONS,
        },
        studentDecisions: {
          [S1]: { status: "approved", feedback: "" },
          [S2]: { status: "approved", feedback: "" },
        },
      },
      [S1, S2],
      new Set(),
      new Set(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.outcome).toBe("approved");
    expect(result.data.headerItems).toHaveLength(9);
    expect(result.data.studentItems).toHaveLength(2);
  });

  it("returns needs_revision when a student row is rejected with feedback and locks prior approvals", () => {
    const result = validateSponsorshipReviewSubmission(
      {
        headerDecisions: {
          location: { status: "approved", feedback: "" },
          projectDurationMonths: { status: "approved", feedback: "" },
          ...APPROVED_NARRATIVE_DECISIONS,
        },
        studentDecisions: {
          [S2]: { status: "changes_requested", feedback: "Please verify school fee." },
        },
      },
      [S1, S2],
      new Set<SponsorshipHeaderFieldKey>(["title"]),
      new Set([S1]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.outcome).toBe("needs_revision");
    expect(result.data.headerItems.find((i) => i.fieldKey === "title")).toMatchObject({
      status: "approved",
      isLocked: true,
    });
    expect(result.data.studentItems.find((i) => i.studentId === S1)).toMatchObject({
      status: "approved",
      isLocked: true,
    });
    expect(result.data.studentItems.find((i) => i.studentId === S2)).toMatchObject({
      status: "changes_requested",
      feedback: "Please verify school fee.",
      isLocked: false,
    });
  });

  it("rejects missing feedback on rejected student rows", () => {
    const result = validateSponsorshipReviewSubmission(
      {
        headerDecisions: {
          title: { status: "approved", feedback: "" },
          location: { status: "approved", feedback: "" },
          projectDurationMonths: { status: "approved", feedback: "" },
          ...APPROVED_NARRATIVE_DECISIONS,
        },
        studentDecisions: {
          [S1]: { status: "changes_requested", feedback: "   " },
        },
      },
      [S1],
      new Set(),
      new Set(),
    );
    expect(result.ok).toBe(false);
  });
});

describe("validateSponsorshipReviewDraft", () => {
  it("saves mixed pending, approved, and changes_requested states with outcome in_progress", () => {
    const result = validateSponsorshipReviewDraft(
      {
        headerDecisions: {
          title: { status: "approved", feedback: "" },
        },
        studentDecisions: {
          [S1]: { status: "changes_requested", feedback: "Verify age." },
        },
      },
      [S1, S2],
      new Set(),
      new Set(),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.outcome).toBe("in_progress");
    expect(result.data.studentItems.find((i) => i.studentId === S2)?.status).toBe("pending");
  });

  it("blocks Save & Exit when a rejected row has no written reason", () => {
    const result = validateSponsorshipReviewDraft(
      {
        headerDecisions: {},
        studentDecisions: {
          [S1]: { status: "changes_requested", feedback: "" },
        },
      },
      [S1],
      new Set(),
      new Set(),
    );
    expect(result.ok).toBe(false);
  });
});

describe("validateSponsorshipRevision", () => {
  it("allows editing and deleting rejected rows while rejecting unauthorized student IDs", () => {
    const allowedHeaders = new Set<SponsorshipHeaderFieldKey>([
      "projectDurationMonths",
      "situation",
    ]);
    const allowedStudents = new Set([S1, S2]);

    const okResult = validateSponsorshipRevision(
      {
        projectDurationMonths: "10",
        situation: "Updated situation overview.",
        deletedStudentIds: [S2],
        students: [
          {
            id: S1,
            firstname: "Student",
            surname: "One",
            schoolName: "School A",
            age: "12",
            grade: "6",
            nextGradeDate: "2028-01-15",
            siblingsTotal: "2",
            siblingsAtCanaan: "1",
            isBoarding: false,
            costSchoolFee: "150000",
          },
        ],
      },
      allowedHeaders,
      allowedStudents,
      "submitted",
      { todayIso: "2026-12-21" },
    );
    expect(okResult.ok).toBe(true);
    if (!okResult.ok) return;
    expect(okResult.data.projectDurationMonths).toBe(10);
    expect(okResult.data.situation).toBe("Updated situation overview.");
    expect(okResult.data.deletedStudentIds).toEqual([S2]);
    expect(okResult.data.updatedStudents).toHaveLength(1);

    const emptyNarrative = validateSponsorshipRevision(
      { situation: "   " },
      new Set<SponsorshipHeaderFieldKey>(["situation"]),
      new Set(),
      "submitted",
    );
    expect(emptyNarrative).toEqual({
      ok: false,
      error: "The situation cannot be empty.",
    });

    const badDelete = validateSponsorshipRevision(
      { deletedStudentIds: ["33333333-3333-4333-8333-333333333333"] },
      new Set(),
      allowedStudents,
      "submitted",
    );
    expect(badDelete.ok).toBe(false);
  });

  it("enforces 2dp currency errors on revised student rows", () => {
    const result = validateSponsorshipRevision(
      {
        students: [
          {
            id: S1,
            costGirlsNeeds: "12.345",
          },
        ],
      },
      new Set(),
      new Set([S1]),
      "in_progress",
    );
    expect(result).toEqual({
      ok: false,
      error: `Student row 1: "Girls' Needs" can have at most 2 decimal places.`,
    });
  });
});
