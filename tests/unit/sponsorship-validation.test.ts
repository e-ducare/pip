import { describe, expect, it } from "vitest";
import {
  calculateSponsorshipTotals,
  formatDateDDMMYYYY,
  validateInfrastructureDraft,
  validateSponsorshipSubmission,
} from "@/lib/project-validation";

const VALID_PROGRAM_ID = "11111111-2222-4333-8444-555555555555";
const VALID_NARRATIVE = {
  situation: "Students need annual tuition and boarding support.",
  risk: "Students risk dropping out without continued support.",
  goal: "Cover full academic year costs for listed students.",
  mission: "Directly supports vulnerable children's education.",
  change: "Students remain enrolled and progress to the next grade.",
  sustainability: "Annual partner budgeting and attendance tracking ensure compliance.",
};

describe("formatDateDDMMYYYY", () => {
  it("formats ISO dates as DD/MM/YYYY", () => {
    expect(formatDateDDMMYYYY("2027-01-15")).toBe("15/01/2027");
    expect(formatDateDDMMYYYY("")).toBe("");
    expect(formatDateDDMMYYYY(null)).toBe("");
  });
});

describe("validateInfrastructureDraft", () => {
  it("requires non-empty project title with exact error message", () => {
    const result = validateInfrastructureDraft({
      programId: VALID_PROGRAM_ID,
      title: "   ",
    });
    expect(result).toEqual({
      ok: false,
      error: "Project Name must be filled before Saving the form",
    });
  });

  it("allows partial narrative fields and blank date in draft mode", () => {
    const result = validateInfrastructureDraft({
      programId: VALID_PROGRAM_ID,
      title: "Water Project Draft",
      situation: "Needs water tank.",
      fundsNeededBy: "",
      people: [{ firstname: "Incomplete", surname: "", familyMembers: "", age: "" }],
      costs: [{ description: "", amount: "", category: "NRC" }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.title).toBe("Water Project Draft");
    expect(result.data.fundsNeededBy).toBeNull();
    expect(result.data.beneficiaries).toEqual([]);
    expect(result.data.costs).toEqual([]);
  });
});

describe("validateSponsorshipSubmission", () => {
  it("requires project name before Save & Exit", () => {
    const result = validateSponsorshipSubmission(
      { programId: VALID_PROGRAM_ID, title: "" },
      "in_progress",
    );
    expect(result).toEqual({
      ok: false,
      error: "Project Name must be filled before Saving the form",
    });
  });

  it("defaults empty cost cells to 0.00 and enforces integer grade", () => {
    const result = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Annual Sponsorship Request",
        currency: "TZS",
        projectDurationMonths: "12",
        ...VALID_NARRATIVE,
        students: [
          {
            firstname: "Student A",
            surname: "Sample",
            schoolName: "Primary School",
            age: "12",
            grade: "5",
            nextGradeDate: "2028-01-15",
            siblingsTotal: "3",
            siblingsAtCanaan: "1",
            isBoarding: true,
            costSchoolFee: "150000",
            costUniformClothes: "",
          },
          // Completely blank row is skipped
          {
            firstname: "",
            surname: "",
            schoolName: "",
            age: "",
            grade: "",
            nextGradeDate: "",
            siblingsTotal: "",
            siblingsAtCanaan: "",
            isBoarding: false,
          },
        ],
      },
      "submitted",
      { todayIso: "2026-12-19" },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.students).toHaveLength(1);
    expect(result.data.students[0].grade).toBe("5");
    expect(result.data.students[0].isBoarding).toBe(true);
    expect(result.data.students[0].costSchoolFee).toBe("150000.00");
    expect(result.data.students[0].costUniformClothes).toBe("0.00");
    expect(result.data.students[0].costOther).toBe("0.00");

    const textGrade = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Annual Sponsorship Request",
        projectDurationMonths: "12",
        ...VALID_NARRATIVE,
        students: [{ firstname: "Student A", grade: "3rd year" }],
      },
      "in_progress",
    );
    expect(textGrade.ok).toBe(false);
  });

  it("enforces mandatory narrative and student fields on submit while keeping them optional on Save & Exit", () => {
    const partialStudent = {
      programId: VALID_PROGRAM_ID,
      title: "Request",
      projectDurationMonths: "12",
      students: [{ firstname: "Student A" }],
    };

    expect(validateSponsorshipSubmission(partialStudent, "in_progress").ok).toBe(true);
    expect(validateSponsorshipSubmission(partialStudent, "submitted").ok).toBe(false);

    const missingNarrative = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Request",
        projectDurationMonths: "12",
        ...VALID_NARRATIVE,
        goal: "   ",
        students: [],
      },
      "submitted",
    );
    expect(missingNarrative).toEqual({
      ok: false,
      error: `Please complete "The goal".`,
    });
  });

  it("rejects past next-grade date on submit, allows invalid age bounds check", () => {
    const pastDateResult = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Sponsorship Request",
        projectDurationMonths: "12",
        ...VALID_NARRATIVE,
        students: [
          {
            firstname: "Student B",
            nextGradeDate: "2026-01-01",
          },
        ],
      },
      "submitted",
      { todayIso: "2026-12-19" },
    );
    expect(pastDateResult.ok).toBe(false);

    const badAgeResult = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Sponsorship Request",
        projectDurationMonths: "12",
        ...VALID_NARRATIVE,
        students: [{ firstname: "Student C", age: "0" }],
      },
      "in_progress",
    );
    expect(badAgeResult.ok).toBe(false);
  });

  it("returns specific cost validation errors for decimals, negatives, and leading dot", () => {
    const tooManyDecimals = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Request",
        students: [{ firstname: "Student A", costGirlsNeeds: "12.345" }],
      },
      "in_progress",
    );
    expect(tooManyDecimals).toEqual({
      ok: false,
      error: `Student row 1: "Girls' Needs" can have at most 2 decimal places.`,
    });

    const negative = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Request",
        students: [{ firstname: "Student A", costGirlsNeeds: "-5" }],
      },
      "in_progress",
    );
    expect(negative).toEqual({
      ok: false,
      error: `Student row 1: "Girls' Needs" cannot be negative.`,
    });

    const leadingDot = validateSponsorshipSubmission(
      {
        programId: VALID_PROGRAM_ID,
        title: "Request",
        students: [{ firstname: "Student A", costGirlsNeeds: ".5" }],
      },
      "in_progress",
    );
    expect(leadingDot).toEqual({
      ok: false,
      error: `Student row 1: "Girls' Needs" must include a leading zero (e.g., 0.50).`,
    });
  });

  it("requires projectDurationMonths >= 1 on submit", () => {
    const missing = validateSponsorshipSubmission(
      { programId: VALID_PROGRAM_ID, title: "Request", projectDurationMonths: "" },
      "submitted",
    );
    expect(missing.ok).toBe(false);

    const zero = validateSponsorshipSubmission(
      { programId: VALID_PROGRAM_ID, title: "Request", projectDurationMonths: "0" },
      "in_progress",
    );
    expect(zero.ok).toBe(false);
  });
});

describe("calculateSponsorshipTotals", () => {
  it("computes per-student and project-level totals in local, USD, EUR, and monthly", () => {
    const totals = calculateSponsorshipTotals(
      [
        {
          costSchoolFee: "100.00",
          costUniformClothes: "20.00",
          costGirlsNeeds: "0.00",
          costHealthInsurance: "0.00",
          costStationaryBooks: "0.00",
          costTransportation: "0.00",
          costPocketMoney: "0.00",
          costNationalExams: "0.00",
          costFood: "0.00",
          costCare: "0.00",
          costOther: "0.00",
        },
        {
          costSchoolFee: "240.00",
          costUniformClothes: "0.00",
          costGirlsNeeds: "0.00",
          costHealthInsurance: "0.00",
          costStationaryBooks: "0.00",
          costTransportation: "0.00",
          costPocketMoney: "0.00",
          costNationalExams: "0.00",
          costFood: "0.00",
          costCare: "0.00",
          costOther: "0.00",
        },
      ],
      { rateToUsd: 1, rateToEur: 0.5 },
      12,
    );

    expect(totals.totalLocal).toBe("360.00");
    expect(totals.totalUsd).toBe("360.00");
    expect(totals.monthlyUsd).toBe("30.00");
    expect(totals.totalEur).toBe("180.00");
    expect(totals.monthlyEur).toBe("15.00");
    expect(totals.perStudent[0].monthlyUsd).toBe("10.00");
    expect(totals.perStudent[1].monthlyEur).toBe("10.00");
  });

  it("returns null monthly values when projectDurationMonths is null", () => {
    const totals = calculateSponsorshipTotals(
      [
        {
          costSchoolFee: "100.00",
          costUniformClothes: "0.00",
          costGirlsNeeds: "0.00",
          costHealthInsurance: "0.00",
          costStationaryBooks: "0.00",
          costTransportation: "0.00",
          costPocketMoney: "0.00",
          costNationalExams: "0.00",
          costFood: "0.00",
          costCare: "0.00",
          costOther: "0.00",
        },
      ],
      { rateToUsd: 1, rateToEur: 0.9 },
      null,
    );

    expect(totals.monthlyUsd).toBeNull();
    expect(totals.monthlyEur).toBeNull();
    expect(totals.perStudent[0].monthlyUsd).toBeNull();
  });
});
