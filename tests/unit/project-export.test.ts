import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  buildExportFilename,
  buildProjectExportModel,
  isProjectFullyApproved,
  serializeExportToCsvFiles,
  serializeExportToCsvZip,
  serializeExportToXlsx,
} from "@/lib/project-export";
import {
  REVIEW_FIELD_KEYS,
  SPONSORSHIP_HEADER_FIELD_KEYS,
} from "@/lib/project-validation";
import type { ProjectDetail } from "@/lib/projects";

function makeApprovedInfrastructureProject(
  overrides: Partial<ProjectDetail> = {},
): ProjectDetail {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    programId: "22222222-2222-4222-8222-222222222222",
    programName: "Tanzania Clean Water",
    programManagerIds: ["pm-1"],
    createdBy: "owner-1",
    applicantName: "Grace Mwangi",
    applicantEmail: "grace@example.org",
    projectType: "infrastructure",
    title: "Mwanza Primary Borehole & Solar Pump",
    referenceCode: "PRJ-INF-2026-014",
    location: "Mwanza, Tanzania",
    currency: "TZS",
    status: "approved",
    currentRound: 3,
    createdAt: "2026-11-01T10:00:00.000Z",
    submittedAt: "2026-11-12T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    infrastructure: {
      situation: "620 students lack reliable drinking water.",
      risk: "=SUM(A1:A2) risky formula text",
      goal: "Install a borehole with solar pump, tank, and taps.",
      mission: "Supports student health and attendance.",
      change: "Clean water 20m from classrooms.",
      sustainability: "Maintained by local water committee.",
      fundsNeededBy: "2027-01-15",
      additionalInfo: 'Contractor quote "Q-42"\nvalid 60 days',
    },
    sponsorship: null,
    sponsorshipStudents: [],
    beneficiaries: [
      {
        id: "ben-1",
        firstname: "Amina",
        surname: "Hassan",
        info: "Head teacher",
        familyMembers: "5",
        age: "38",
      },
      {
        id: "ben-2",
        firstname: "Nguyễn",
        surname: "An",
        info: "Student rep",
        familyMembers: "4",
        age: "12",
      },
    ],
    costs: [
      { id: "cost-1", description: "Drilling", amount: "18500000.00", category: "NRC" },
      { id: "cost-2", description: "Annual service", amount: "1500000.00", category: "RC" },
    ],
    latestReview: {
      id: "rev-3",
      roundNumber: 3,
      reviewedBy: "admin-secret-id",
      outcome: "approved",
      dateSent: "2026-11-20T10:00:00.000Z",
      createdAt: "2026-11-20T09:00:00.000Z",
      items: REVIEW_FIELD_KEYS.map((fieldKey) => ({
        id: `item-${fieldKey}`,
        fieldKey,
        status: "approved",
        feedback: "SECRET_ROUND_FEEDBACK",
        isLocked: true,
      })),
      sponsorshipHeaderItems: [],
      sponsorshipStudentItems: [],
    },
    ...overrides,
  };
}

function makeApprovedSponsorshipProject(overrides: Partial<ProjectDetail> = {}): ProjectDetail {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    programId: "44444444-4444-4444-8444-444444444444",
    programName: "Tanzania Student Sponsorship",
    programManagerIds: ["pm-1"],
    createdBy: "owner-1",
    applicantName: "Daniel Njoroge",
    applicantEmail: "daniel@example.org",
    projectType: "sponsorship",
    title: "Canaan Secondary Cohort 2027",
    referenceCode: "PRJ-SPO-2026-009",
    location: "Arusha, Tanzania",
    currency: "TZS",
    status: "approved",
    currentRound: 2,
    createdAt: "2026-12-01T10:00:00.000Z",
    submittedAt: "2026-12-04T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
    infrastructure: null,
    sponsorship: {
      projectDurationMonths: 12,
      situation: "Four students need tuition and boarding support.",
      risk: "Risk of dropout before national exams.",
      goal: "Fund full-year secondary education.",
      mission: "Equitable access to education.",
      change: "Full-year stable enrollment.",
      sustainability: "Verified termly invoices.",
      fxRateToUsd: "0.00038000",
      fxRateToEur: "0.00035000",
      fxRateLockedAt: "2026-12-04T10:00:00.000Z",
      totalLocal: "2730000.00",
      totalUsd: "1037.40",
      monthlyUsd: "86.45",
      totalEur: "955.50",
      monthlyEur: "79.63",
    },
    sponsorshipStudents: [
      {
        id: "stu-1",
        firstname: "Rehema",
        surname: "Kilonzo",
        schoolName: "Arusha Girls Secondary",
        age: "14",
        grade: "8",
        nextGradeDate: "2027-01-15",
        siblingsTotal: "4",
        siblingsAtCanaan: "2",
        isBoarding: true,
        costSchoolFee: "1400000.00",
        costUniformClothes: "180000.00",
        costGirlsNeeds: "120000.00",
        costHealthInsurance: "90000.00",
        costStationaryBooks: "150000.00",
        costTransportation: "80000.00",
        costPocketMoney: "60000.00",
        costNationalExams: "75000.00",
        costFood: "480000.00",
        costCare: "100000.00",
        costOther: "45000.00",
        totalLocal: "2730000.00",
        totalUsd: "1037.40",
        monthlyUsd: "86.45",
        totalEur: "955.50",
        monthlyEur: "79.63",
      },
    ],
    beneficiaries: [],
    costs: [],
    latestReview: {
      id: "rev-2",
      roundNumber: 2,
      reviewedBy: "admin-secret-id",
      outcome: "approved",
      dateSent: "2026-12-10T10:00:00.000Z",
      createdAt: "2026-12-10T09:00:00.000Z",
      items: [],
      sponsorshipHeaderItems: SPONSORSHIP_HEADER_FIELD_KEYS.map((fieldKey) => ({
        id: `hdr-${fieldKey}`,
        fieldKey,
        status: "approved",
        feedback: "SECRET_HEADER_FEEDBACK",
        isLocked: true,
      })),
      sponsorshipStudentItems: [
        {
          id: "stu-rev-1",
          studentId: "stu-1",
          status: "approved",
          feedback: "SECRET_STUDENT_FEEDBACK",
          isLocked: true,
        },
      ],
    },
    ...overrides,
  };
}

describe("isProjectFullyApproved", () => {
  it("accepts fully approved infrastructure and sponsorship projects", () => {
    expect(isProjectFullyApproved(makeApprovedInfrastructureProject())).toBe(true);
    expect(isProjectFullyApproved(makeApprovedSponsorshipProject())).toBe(true);
  });

  it("rejects non-approved statuses", () => {
    for (const status of ["in_progress", "submitted", "needs_revision"] as const) {
      expect(isProjectFullyApproved(makeApprovedInfrastructureProject({ status }))).toBe(false);
      expect(isProjectFullyApproved(makeApprovedSponsorshipProject({ status }))).toBe(false);
    }
  });

  it("rejects status=approved when latestReview is missing or not approved", () => {
    expect(isProjectFullyApproved(makeApprovedInfrastructureProject({ latestReview: null }))).toBe(
      false,
    );
    const base = makeApprovedInfrastructureProject();
    expect(
      isProjectFullyApproved(
        makeApprovedInfrastructureProject({
          latestReview: { ...base.latestReview!, outcome: "needs_revision" },
        }),
      ),
    ).toBe(false);
  });

  it("rejects infrastructure when any review field is missing or unapproved", () => {
    const base = makeApprovedInfrastructureProject();
    expect(
      isProjectFullyApproved(
        makeApprovedInfrastructureProject({
          latestReview: {
            ...base.latestReview!,
            items: base.latestReview!.items.slice(0, -1),
          },
        }),
      ),
    ).toBe(false);

    expect(
      isProjectFullyApproved(
        makeApprovedInfrastructureProject({
          latestReview: {
            ...base.latestReview!,
            items: base.latestReview!.items.map((item, i) =>
              i === 0 ? { ...item, status: "changes_requested" } : item,
            ),
          },
        }),
      ),
    ).toBe(false);
  });

  it("rejects sponsorship when a header item or student row is missing or unapproved", () => {
    const base = makeApprovedSponsorshipProject();
    expect(
      isProjectFullyApproved(
        makeApprovedSponsorshipProject({
          latestReview: {
            ...base.latestReview!,
            sponsorshipHeaderItems: base.latestReview!.sponsorshipHeaderItems.slice(1),
          },
        }),
      ),
    ).toBe(false);

    expect(
      isProjectFullyApproved(
        makeApprovedSponsorshipProject({
          latestReview: {
            ...base.latestReview!,
            sponsorshipStudentItems: [],
          },
        }),
      ),
    ).toBe(false);
  });
});

describe("buildProjectExportModel & role-based FX visibility", () => {
  it("excludes all review round fields, reviewer IDs, and feedback from infrastructure export", () => {
    const model = buildProjectExportModel(makeApprovedInfrastructureProject());
    expect(model.sheets.map((s) => s.csvFilename)).toEqual([
      "summary.csv",
      "beneficiaries.csv",
      "costs.csv",
    ]);

    const serialized = JSON.stringify(model.sheets);
    expect(serialized).not.toContain("SECRET_ROUND_FEEDBACK");
    expect(serialized).not.toContain("admin-secret-id");
    expect(serialized).not.toMatch(/round\s*\d/i);
    expect(serialized).toContain("18500000");
    expect(serialized).toContain("20000000");
  });

  it("hides FX rates, USD/EUR, and monthly columns when includeFxTotals is false (program_manager)", () => {
    const model = buildProjectExportModel(makeApprovedSponsorshipProject(), {
      includeFxTotals: false,
    });
    const summaryText = JSON.stringify(model.sheets[0].rows);
    const studentsHeader = model.sheets[1].rows[0];

    expect(summaryText).not.toContain("FX Rate");
    expect(summaryText).not.toContain("USD");
    expect(summaryText).not.toContain("EUR");
    expect(summaryText).not.toContain("Monthly Cost");
    expect(studentsHeader).not.toContain("Total (USD)");
    expect(studentsHeader).not.toContain("Monthly (USD)");
    expect(studentsHeader).not.toContain("Total (EUR)");
    expect(studentsHeader).not.toContain("Monthly (EUR)");
    expect(studentsHeader).toContain("Total (TZS)");
  });

  it("includes FX rates, USD/EUR, and monthly columns when includeFxTotals is true (admin/board)", () => {
    const model = buildProjectExportModel(makeApprovedSponsorshipProject(), {
      includeFxTotals: true,
    });
    const summaryText = JSON.stringify(model.sheets[0].rows);
    const studentsHeader = model.sheets[1].rows[0];

    expect(summaryText).toContain("FX Rate (1 TZS to USD)");
    expect(summaryText).toContain("FX Rate (1 TZS to EUR)");
    expect(summaryText).toContain("FX Rate Locked At");
    expect(summaryText).toContain("Total Cost (USD)");
    expect(summaryText).toContain("Monthly Cost (USD)");
    expect(summaryText).toContain("Total Cost (EUR)");
    expect(summaryText).toContain("Monthly Cost (EUR)");
    expect(studentsHeader).toContain("Total (USD)");
    expect(studentsHeader).toContain("Monthly (USD)");
    expect(studentsHeader).toContain("Total (EUR)");
    expect(studentsHeader).toContain("Monthly (EUR)");
    expect(summaryText).not.toContain("SECRET_HEADER_FEEDBACK");
    expect(JSON.stringify(model.sheets)).not.toContain("SECRET_STUDENT_FEEDBACK");
  });
});

describe("CSV ZIP and Excel serialization", () => {
  it("writes RFC 4180 UTF-8 BOM CSVs with formula injection guard and bundles them in a valid ZIP", () => {
    const model = buildProjectExportModel(makeApprovedInfrastructureProject());
    const files = serializeExportToCsvFiles(model);
    expect(Object.keys(files)).toEqual(["summary.csv", "beneficiaries.csv", "costs.csv"]);
    expect(files["summary.csv"].startsWith("\uFEFF")).toBe(true);
    expect(files["summary.csv"]).toContain("'=SUM(A1:A2) risky formula text");
    expect(files["summary.csv"]).toContain('"Contractor quote ""Q-42""\nvalid 60 days"');
    expect(files["beneficiaries.csv"]).toContain("Nguyễn");

    const zipBytes = serializeExportToCsvZip(model);
    const unzipped = unzipSync(zipBytes);
    expect(Object.keys(unzipped).sort()).toEqual([
      "beneficiaries.csv",
      "costs.csv",
      "summary.csv",
    ]);
    expect(strFromU8(unzipped["beneficiaries.csv"])).toContain("Nguyễn");
  });

  it("produces valid multi-sheet .xlsx archives for both infrastructure and sponsorship", async () => {
    const infraModel = buildProjectExportModel(makeApprovedInfrastructureProject());
    const infraXlsx = await serializeExportToXlsx(infraModel);
    expect(infraXlsx[0]).toBe(0x50);
    expect(infraXlsx[1]).toBe(0x4b);
    const infraFiles = unzipSync(infraXlsx);
    expect(infraFiles["xl/worksheets/sheet1.xml"]).toBeDefined();
    expect(infraFiles["xl/worksheets/sheet2.xml"]).toBeDefined();
    expect(infraFiles["xl/worksheets/sheet3.xml"]).toBeDefined();

    const sponsorModel = buildProjectExportModel(makeApprovedSponsorshipProject(), {
      includeFxTotals: true,
    });
    const sponsorXlsx = await serializeExportToXlsx(sponsorModel);
    expect(sponsorXlsx[0]).toBe(0x50);
    expect(sponsorXlsx[1]).toBe(0x4b);
    const sponsorFiles = unzipSync(sponsorXlsx);
    expect(sponsorFiles["xl/worksheets/sheet1.xml"]).toBeDefined();
    expect(sponsorFiles["xl/worksheets/sheet2.xml"]).toBeDefined();
    const workbookXml = strFromU8(sponsorFiles["xl/workbook.xml"]);
    expect(workbookXml).toContain('name="Summary"');
    expect(workbookXml).toContain('name="Students"');
  });

  it("builds safe filenames with appropriate extension", () => {
    const infra = makeApprovedInfrastructureProject();
    expect(buildExportFilename(infra, "zip")).toBe(
      "PRJ-INF-2026-014_mwanza-primary-borehole-solar-pump.zip",
    );
    expect(buildExportFilename(infra, "xlsx")).toBe(
      "PRJ-INF-2026-014_mwanza-primary-borehole-solar-pump.xlsx",
    );
  });
});
