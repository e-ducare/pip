import { describe, expect, it } from "vitest";
import {
  REVIEW_FIELD_KEYS,
  isValidIsoDate,
  validateInfrastructureSubmission,
  validateReviewDraft,
  validateReviewSubmission,
  validateRevisionDraft,
  validateRevisionPayload,
  type ReviewFieldKey,
} from "@/lib/project-validation";

const VALID_PROGRAM_ID = "11111111-2222-4333-8444-555555555555";

function validSubmissionPayload() {
  return {
    programId: VALID_PROGRAM_ID,
    projectType: "infrastructure",
    title: "Clean Water System",
    location: "Northern Region",
    situation: "The school lacks a clean drinking water point.",
    risk: "Students miss school days due to waterborne illness.",
    goal: "Install a filtered water station on school grounds.",
    mission: "Supports holistic student health and educational attendance.",
    change: "Replaces an uncovered well with a maintained water point.",
    sustainability: "School maintenance committee funds annual filter swaps.",
    fundsNeededBy: "2027-02-15",
    additionalInfo: "Indoor utility room is ready.",
    people: [
      { firstname: "Asha", surname: "Devi", info: "Grade 5", familyMembers: "5", age: "10" },
      // Blank starter row should be skipped cleanly
      { firstname: "", surname: "", info: "", familyMembers: "", age: "" },
    ],
    costs: [
      { description: "Filtration unit", amount: "48500", category: "NRC" },
      // Starter row with default NRC category and empty description/amount should be skipped
      { description: "", amount: "", category: "NRC" },
    ],
  };
}

describe("isValidIsoDate", () => {
  it("accepts real calendar dates and rejects invalid ones", () => {
    expect(isValidIsoDate("2027-02-15")).toBe(true);
    expect(isValidIsoDate("2028-02-29")).toBe(true);
    expect(isValidIsoDate("2027-02-29")).toBe(false);
    expect(isValidIsoDate("2027-13-01")).toBe(false);
    expect(isValidIsoDate("15-02-2027")).toBe(false);
  });
});

describe("validateInfrastructureSubmission", () => {
  it("accepts a valid submission and filters blank starter rows", () => {
    const result = validateInfrastructureSubmission(validSubmissionPayload());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.programId).toBe(VALID_PROGRAM_ID);
    expect(result.data.title).toBe("Clean Water System");
    expect(result.data.currency).toBe("USD");
    expect(result.data.beneficiaries).toEqual([
      { firstname: "Asha", surname: "Devi", additionalInfo: "Grade 5", familyMembers: 5, age: 10 },
    ]);
    expect(result.data.costs).toEqual([
      { description: "Filtration unit", amount: "48500.00", category: "NRC" },
    ]);
  });

  it("accepts VND, TZS, USD, and EUR and rejects unsupported currencies", () => {
    for (const currency of ["VND", "TZS", "USD", "EUR"] as const) {
      const result = validateInfrastructureSubmission({
        ...validSubmissionPayload(),
        currency,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.currency).toBe(currency);
    }

    expect(
      validateInfrastructureSubmission({ ...validSubmissionPayload(), currency: "GBP" }).ok,
    ).toBe(false);
    expect(validateInfrastructureSubmission({ ...validSubmissionPayload(), currency: "" }).ok).toBe(
      false,
    );
  });

  it("rejects missing programId, title, location, or invalid date", () => {
    expect(
      validateInfrastructureSubmission({ ...validSubmissionPayload(), programId: "not-a-uuid" }).ok,
    ).toBe(false);
    expect(validateInfrastructureSubmission({ ...validSubmissionPayload(), title: "   " }).ok).toBe(
      false,
    );
    expect(validateInfrastructureSubmission({ ...validSubmissionPayload(), location: "" }).ok).toBe(
      false,
    );
    expect(
      validateInfrastructureSubmission({ ...validSubmissionPayload(), fundsNeededBy: "2027-02-31" })
        .ok,
    ).toBe(false);
  });

  it("rejects beneficiary and cost constraint violations", () => {
    expect(
      validateInfrastructureSubmission({
        ...validSubmissionPayload(),
        people: [{ firstname: "Student", surname: "A", info: "", familyMembers: "0", age: "10" }],
      }).ok,
    ).toBe(false);

    expect(
      validateInfrastructureSubmission({
        ...validSubmissionPayload(),
        people: [{ firstname: "Student", surname: "", info: "", familyMembers: "3", age: "10" }],
      }).ok,
    ).toBe(false);

    expect(
      validateInfrastructureSubmission({
        ...validSubmissionPayload(),
        people: [{ firstname: "Student", surname: "A", info: "", familyMembers: "3", age: "118" }],
      }).ok,
    ).toBe(false);

    expect(
      validateInfrastructureSubmission({
        ...validSubmissionPayload(),
        costs: [{ description: "Pipe", amount: "-5", category: "NRC" }],
      }).ok,
    ).toBe(false);

    expect(
      validateInfrastructureSubmission({
        ...validSubmissionPayload(),
        costs: [{ description: "Pipe", amount: "100", category: "OTHER" }],
      }).ok,
    ).toBe(false);
  });
});

describe("validateReviewSubmission", () => {
  function allApprovedDecisions() {
    return Object.fromEntries(
      REVIEW_FIELD_KEYS.map((key) => [key, { status: "approved", feedback: "" }]),
    );
  }

  it("returns approved outcome when all items are approved", () => {
    const result = validateReviewSubmission({ decisions: allApprovedDecisions() }, new Set());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.outcome).toBe("approved");
    expect(result.data.items).toHaveLength(10);
    expect(result.data.items.every((item) => item.status === "approved" && !item.isLocked)).toBe(
      true,
    );
  });

  it("requires non-empty feedback whenever changes are requested", () => {
    const decisions = allApprovedDecisions();
    decisions.situation = { status: "changes_requested", feedback: "   " };

    const missing = validateReviewSubmission({ decisions }, new Set());
    expect(missing.ok).toBe(false);

    decisions.situation = { status: "changes_requested", feedback: "Add water test dates." };
    const valid = validateReviewSubmission({ decisions }, new Set());
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    expect(valid.data.outcome).toBe("needs_revision");
  });

  it("forces prior-round approved items to stay approved and locked even if client tampers", () => {
    const decisions = allApprovedDecisions();
    // Simulate client attempting to change a locked field back to changes_requested
    decisions.goal = { status: "changes_requested", feedback: "Trying to unlock" };
    decisions.situation = { status: "changes_requested", feedback: "Needs more detail" };

    const locked = new Set<ReviewFieldKey>(["goal", "mission"]);
    const result = validateReviewSubmission({ decisions }, locked);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const goalItem = result.data.items.find((item) => item.fieldKey === "goal");
    const situationItem = result.data.items.find((item) => item.fieldKey === "situation");

    expect(goalItem).toEqual({
      fieldKey: "goal",
      status: "approved",
      feedback: "",
      isLocked: true,
    });
    expect(situationItem).toEqual({
      fieldKey: "situation",
      status: "changes_requested",
      feedback: "Needs more detail",
      isLocked: false,
    });
  });
});

describe("validateRevisionPayload (server-side allowlisting)", () => {
  it("only includes fields marked changes_requested and drops locked fields", () => {
    const allowed = new Set<ReviewFieldKey>(["situation", "costs"]);
    const result = validateRevisionPayload(
      {
        situation: "Updated water test details from last month.",
        // Locked fields sent maliciously in the request body must be ignored
        goal: "Tampered goal",
        risk: "Tampered risk",
        fundsNeededBy: "2030-01-01",
        beneficiaries: [
          { firstname: "Injected", surname: "User", info: "", familyMembers: "2", age: "9" },
        ],
        costs: [{ description: "Updated filtration unit", amount: "49000.5", category: "NRC" }],
      },
      allowed,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.infrastructureFields).toEqual({
      situation: "Updated water test details from last month.",
    });
    expect(result.data.beneficiaries).toBeUndefined();
    expect(result.data.costs).toEqual([
      { description: "Updated filtration unit", amount: "49000.50", category: "NRC" },
    ]);
  });

  it("rejects revision when a requested field is missing or invalid", () => {
    const allowed = new Set<ReviewFieldKey>(["situation", "fundsNeededBy"]);

    expect(
      validateRevisionPayload({ situation: "Updated text", fundsNeededBy: "not-a-date" }, allowed)
        .ok,
    ).toBe(false);

    expect(
      validateRevisionPayload({ situation: "   ", fundsNeededBy: "2027-03-01" }, allowed).ok,
    ).toBe(false);
  });

  it("requires non-empty beneficiaries or costs when those sections are flagged", () => {
    expect(
      validateRevisionPayload({ beneficiaries: [] }, new Set<ReviewFieldKey>(["beneficiaries"])).ok,
    ).toBe(false);

    expect(
      validateRevisionPayload(
        { costs: [{ description: "", amount: "", category: "NRC" }] },
        new Set<ReviewFieldKey>(["costs"]),
      ).ok,
    ).toBe(false);
  });
});

describe("validateReviewDraft", () => {
  it("preserves approved, changes_requested, and pending decisions with outcome in_progress", () => {
    const locked = new Set<ReviewFieldKey>(["risk"]);
    const result = validateReviewDraft(
      {
        decisions: {
          situation: { status: "approved", feedback: "" },
          goal: { status: "changes_requested", feedback: "Clarify timeline." },
          mission: { status: "pending", feedback: "" },
        },
      },
      locked,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.outcome).toBe("in_progress");
    const byKey = new Map(result.data.items.map((item) => [item.fieldKey, item]));
    expect(byKey.get("risk")).toMatchObject({ status: "approved", isLocked: true });
    expect(byKey.get("situation")).toMatchObject({ status: "approved", isLocked: false });
    expect(byKey.get("goal")).toMatchObject({
      status: "changes_requested",
      feedback: "Clarify timeline.",
      isLocked: false,
    });
    expect(byKey.get("mission")).toMatchObject({ status: "pending", isLocked: false });
  });

  it("rejects changes_requested without written feedback on Save & Exit", () => {
    const result = validateReviewDraft(
      {
        decisions: {
          goal: { status: "changes_requested", feedback: "   " },
        },
      },
      new Set<ReviewFieldKey>(),
    );
    expect(result.ok).toBe(false);
  });
});

describe("validateRevisionDraft", () => {
  it("accepts partial flagged edits and skips incomplete table rows", () => {
    const allowed = new Set<ReviewFieldKey>(["situation", "beneficiaries", "fundsNeededBy"]);
    const result = validateRevisionDraft(
      {
        situation: "Partial update",
        fundsNeededBy: "",
        beneficiaries: [
          { firstname: "Student A", surname: "One", info: "", familyMembers: "3", age: "10" },
          { firstname: "Incomplete", surname: "", familyMembers: "", age: "" },
        ],
      },
      allowed,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.infrastructureFields).toEqual({ situation: "Partial update" });
    expect(result.data.beneficiaries).toEqual([
      { firstname: "Student A", surname: "One", additionalInfo: null, familyMembers: 3, age: 10 },
    ]);
  });
});
