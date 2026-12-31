import { strToU8, zipSync } from "fflate";
import writeXlsxFile, {
  type Cell,
  type Row,
  type Sheet,
} from "write-excel-file/universal-single-thread";
import {
  CURRENCY_META,
  NARRATIVE_FIELD_KEYS,
  NARRATIVE_FIELD_LABELS,
  REVIEW_FIELD_KEYS,
  SPONSORSHIP_COST_KEYS,
  SPONSORSHIP_COST_LABELS,
  SPONSORSHIP_HEADER_FIELD_KEYS,
  formatDateDDMMYYYY,
  type ProjectCurrency,
} from "./project-validation";
import type { ProjectDetail } from "./projects";

export type ExportFormat = "csv" | "xlsx";

export type ExportSheetModel = {
  /** Excel sheet tab name (max 31 chars, human readable). */
  name: string;
  /** Filename inside the CSV .zip archive. */
  csvFilename: string;
  rows: (string | number)[][];
};

export type ProjectExportModel = {
  projectType: ProjectDetail["projectType"];
  currency: ProjectCurrency;
  includeFxTotals: boolean;
  sheets: ExportSheetModel[];
  /** Internal reference used for styled Excel generation with formulas. */
  sourceProject: ProjectDetail;
};

const EXCEL_HEADER_BG = "#189F4D";
const EXCEL_HEADER_FG = "#FFFFFF";
const EXCEL_SECTION_BG = "#CDEFC7";
const EXCEL_LABEL_BG = "#EDEEF3";
const EXCEL_TOTAL_BG = "#DFFADA";
const EXCEL_SUBTOTAL_BG = "#F7F7F7";
const EXCEL_BORDER = "#D1D6E5";
const EXCEL_TEXT = "#14243A";

const displayDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDisplayDate(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "";
  const date = new Date(isoTimestamp);
  return Number.isNaN(date.getTime()) ? isoTimestamp : displayDateFormatter.format(date);
}

function toFiniteNumber(raw: string | number | null | undefined): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  if (raw === null || raw === undefined || raw === "") return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toOptionalNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function excelColumnLetter(index: number): string {
  let n = index + 1;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function moneyFormat(currency: ProjectCurrency): string {
  return CURRENCY_META[currency].decimals === 0 ? "#,##0" : "#,##0.00";
}

function sanitizeFilenamePart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function formatCsvScalar(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  let text = String(value);
  // Neutralize spreadsheet formula injection for string values.
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function projectReference(project: ProjectDetail): string {
  return project.referenceCode ?? `PRJ-${project.id.slice(0, 8).toUpperCase()}`;
}

/**
 * Verifies final approval strictly at the item level (never relying on status alone).
 */
export function isProjectFullyApproved(project: ProjectDetail): boolean {
  if (project.status !== "approved") return false;
  if (!project.latestReview || project.latestReview.outcome !== "approved") return false;

  if (project.projectType === "infrastructure") {
    if (!project.infrastructure) return false;
    const itemMap = new Map(project.latestReview.items.map((item) => [item.fieldKey, item]));
    return REVIEW_FIELD_KEYS.every((key) => itemMap.get(key)?.status === "approved");
  }

  if (project.projectType === "sponsorship") {
    if (!project.sponsorship) return false;
    const headerMap = new Map(
      project.latestReview.sponsorshipHeaderItems.map((item) => [item.fieldKey, item]),
    );
    const headersApproved = SPONSORSHIP_HEADER_FIELD_KEYS.every(
      (key) => headerMap.get(key)?.status === "approved",
    );
    if (!headersApproved) return false;

    const studentMap = new Map(
      project.latestReview.sponsorshipStudentItems.map((item) => [item.studentId, item]),
    );
    return project.sponsorshipStudents.every(
      (student) => studentMap.get(student.id)?.status === "approved",
    );
  }

  return false;
}

export function buildExportFilename(project: ProjectDetail, extension: "zip" | "xlsx"): string {
  const ref = sanitizeFilenamePart(projectReference(project)).toUpperCase() || "PROJECT";
  const slug = sanitizeFilenamePart(project.title) || "export";
  return `${ref}_${slug}.${extension}`;
}

/**
 * Builds the normalized export representation containing ONLY approved form data
 * and zero review-round history, reviewer names, or feedback comments.
 */
export function buildProjectExportModel(
  project: ProjectDetail,
  options: { includeFxTotals?: boolean } = {},
): ProjectExportModel {
  const includeFxTotals = Boolean(options.includeFxTotals);
  const reference = projectReference(project);
  const submittedOn = formatDisplayDate(project.submittedAt ?? project.createdAt);

  if (project.projectType === "infrastructure" && project.infrastructure) {
    const infra = project.infrastructure;
    const nrcTotal = project.costs
      .filter((c) => c.category === "NRC")
      .reduce((sum, c) => sum + toFiniteNumber(c.amount), 0);
    const rcTotal = project.costs
      .filter((c) => c.category === "RC")
      .reduce((sum, c) => sum + toFiniteNumber(c.amount), 0);
    const grandTotal = nrcTotal + rcTotal;

    const summaryRows: (string | number)[][] = [
      ["Field", "Value"],
      ["Reference Code", reference],
      ["Project Name", project.title],
      ["Project Type", "Infrastructure"],
      ["Program", project.programName],
      ["Applicant", project.applicantName || project.applicantEmail],
      ["Applicant Email", project.applicantEmail],
      ["Location", project.location],
      ["Currency", project.currency],
      ["Submitted On", submittedOn],
      ["Status", "Approved"],
      ["Funds Needed By", formatDateDDMMYYYY(infra.fundsNeededBy)],
      ["Additional Information", infra.additionalInfo],
      [`Total Non-Recurring Costs (NRC) (${project.currency})`, nrcTotal],
      [`Total Recurring Costs (RC) (${project.currency})`, rcTotal],
      [`Grand Total (${project.currency})`, grandTotal],
      ["Total Beneficiaries", project.beneficiaries.length],
      ...NARRATIVE_FIELD_KEYS.map((key) => [NARRATIVE_FIELD_LABELS[key], infra[key]]),
    ];

    const beneficiaryRows: (string | number)[][] = [
      ["First Name", "Surname", "Additional Info", "N. Family Members", "Age"],
      ...project.beneficiaries.map((b) => [
        b.firstname,
        b.surname,
        b.info,
        toFiniteNumber(b.familyMembers),
        toFiniteNumber(b.age),
      ]),
    ];

    const costRows: (string | number)[][] = [
      ["Description", `Amount (${project.currency})`, "Category"],
      ...project.costs.map((c) => [c.description, toFiniteNumber(c.amount), c.category]),
    ];

    return {
      projectType: "infrastructure",
      currency: project.currency,
      includeFxTotals: false,
      sourceProject: project,
      sheets: [
        { name: "Summary", csvFilename: "summary.csv", rows: summaryRows },
        { name: "Beneficiaries", csvFilename: "beneficiaries.csv", rows: beneficiaryRows },
        { name: "Costs", csvFilename: "costs.csv", rows: costRows },
      ],
    };
  }

  const sponsorship = project.sponsorship;
  const students = project.sponsorshipStudents;
  const totalLocal = sponsorship
    ? toFiniteNumber(sponsorship.totalLocal)
    : students.reduce((sum, s) => sum + toFiniteNumber(s.totalLocal), 0);
  const totalUsd = sponsorship ? toFiniteNumber(sponsorship.totalUsd) : 0;
  const monthlyUsd = sponsorship ? toOptionalNumber(sponsorship.monthlyUsd) : null;
  const totalEur = sponsorship ? toFiniteNumber(sponsorship.totalEur) : 0;
  const monthlyEur = sponsorship ? toOptionalNumber(sponsorship.monthlyEur) : null;

  const summaryRows: (string | number)[][] = [
    ["Field", "Value"],
    ["Reference Code", reference],
    ["Project Name", project.title],
    ["Project Type", "Sponsorship"],
    ["Program", project.programName],
    ["Applicant", project.applicantName || project.applicantEmail],
    ["Applicant Email", project.applicantEmail],
    ["Location", project.location],
    ["Currency", project.currency],
    ["Project Duration (months)", sponsorship?.projectDurationMonths ?? ""],
    ["Submitted On", submittedOn],
    ["Status", "Approved"],
    ...(includeFxTotals && sponsorship
      ? [
          [
            `FX Rate (1 ${project.currency} to USD)`,
            toOptionalNumber(sponsorship.fxRateToUsd) ?? "",
          ],
          [
            `FX Rate (1 ${project.currency} to EUR)`,
            toOptionalNumber(sponsorship.fxRateToEur) ?? "",
          ],
          ["FX Rate Locked At", formatDisplayDate(sponsorship.fxRateLockedAt)],
        ]
      : []),
    ["Total Students", students.length],
    [`Total Cost (${project.currency})`, totalLocal],
    ...(includeFxTotals
      ? [
          ["Total Cost (USD)", totalUsd],
          ["Monthly Cost (USD)", monthlyUsd ?? ""],
          ["Total Cost (EUR)", totalEur],
          ["Monthly Cost (EUR)", monthlyEur ?? ""],
        ]
      : []),
    ...NARRATIVE_FIELD_KEYS.map((key) => [NARRATIVE_FIELD_LABELS[key], sponsorship?.[key] ?? ""]),
  ];

  const studentHeader: string[] = [
    "First Name",
    "Surname",
    "School Name",
    "Age",
    "Grade",
    "Next Grade Date",
    "Siblings Total",
    "Siblings at Canaan",
    "Boarding",
    ...SPONSORSHIP_COST_KEYS.map((key) => `${SPONSORSHIP_COST_LABELS[key]} (${project.currency})`),
    `Total (${project.currency})`,
    ...(includeFxTotals ? ["Total (USD)", "Monthly (USD)", "Total (EUR)", "Monthly (EUR)"] : []),
  ];

  const studentRows: (string | number)[][] = [
    studentHeader,
    ...students.map((student) => [
      student.firstname,
      student.surname,
      student.schoolName,
      toOptionalNumber(student.age) ?? "",
      student.grade,
      formatDateDDMMYYYY(student.nextGradeDate),
      toOptionalNumber(student.siblingsTotal) ?? "",
      toOptionalNumber(student.siblingsAtCanaan) ?? "",
      student.isBoarding ? "Yes" : "No",
      ...SPONSORSHIP_COST_KEYS.map((key) => toFiniteNumber(student[key])),
      toFiniteNumber(student.totalLocal),
      ...(includeFxTotals
        ? [
            toFiniteNumber(student.totalUsd),
            toOptionalNumber(student.monthlyUsd) ?? "",
            toFiniteNumber(student.totalEur),
            toOptionalNumber(student.monthlyEur) ?? "",
          ]
        : []),
    ]),
  ];

  return {
    projectType: "sponsorship",
    currency: project.currency,
    includeFxTotals,
    sourceProject: project,
    sheets: [
      { name: "Summary", csvFilename: "summary.csv", rows: summaryRows },
      { name: "Students", csvFilename: "students.csv", rows: studentRows },
    ],
  };
}

/**
 * Serializes each export table as its own RFC 4180 UTF-8 BOM CSV string.
 */
export function serializeExportToCsvFiles(model: ProjectExportModel): Record<string, string> {
  const files: Record<string, string> = {};
  for (const sheet of model.sheets) {
    const content = sheet.rows.map((row) => row.map(formatCsvScalar).join(",")).join("\r\n");
    files[sheet.csvFilename] = `\uFEFF${content}`;
  }
  return files;
}

/**
 * Packages the per-table CSV files into a single compressed .zip archive.
 */
export function serializeExportToCsvZip(model: ProjectExportModel): Uint8Array {
  const csvFiles = serializeExportToCsvFiles(model);
  const zipInput: Record<string, Uint8Array> = {};
  for (const [filename, content] of Object.entries(csvFiles)) {
    zipInput[filename] = strToU8(content);
  }
  return zipSync(zipInput, { level: 6 });
}

function headerCell(value: string, align: "left" | "center" | "right" = "left"): Cell {
  return {
    value,
    type: String,
    fontWeight: "bold",
    textColor: EXCEL_HEADER_FG,
    backgroundColor: EXCEL_HEADER_BG,
    align,
    alignVertical: "center",
    wrap: true,
    borderColor: EXCEL_HEADER_BG,
    borderStyle: "thin",
  };
}

function sectionBannerRow(left: string, right: string): Row {
  return [
    {
      value: left,
      type: String,
      fontWeight: "bold",
      textColor: EXCEL_TEXT,
      backgroundColor: EXCEL_SECTION_BG,
      borderColor: EXCEL_BORDER,
      borderStyle: "thin",
    },
    {
      value: right,
      type: String,
      fontWeight: "bold",
      textColor: EXCEL_TEXT,
      backgroundColor: EXCEL_SECTION_BG,
      borderColor: EXCEL_BORDER,
      borderStyle: "thin",
    },
  ];
}

function kvRow(
  label: string,
  value: string | number | null,
  options: {
    wrap?: boolean;
    format?: string;
    formula?: string;
    backgroundColor?: string;
    bold?: boolean;
    align?: "left" | "right" | "center";
  } = {},
): Row {
  const labelCell: Cell = {
    value: label,
    type: String,
    fontWeight: options.bold ? "bold" : undefined,
    textColor: EXCEL_TEXT,
    backgroundColor: options.backgroundColor ?? EXCEL_LABEL_BG,
    alignVertical: "top",
    wrap: true,
    borderColor: EXCEL_BORDER,
    borderStyle: "thin",
  };

  let valueCell: Cell;
  if (typeof value === "number") {
    valueCell = {
      value,
      type: Number,
      ...(options.formula ? { formula: options.formula } : {}),
      ...(options.format ? { format: options.format } : {}),
      fontWeight: options.bold ? "bold" : undefined,
      textColor: EXCEL_TEXT,
      backgroundColor: options.backgroundColor,
      align: options.align ?? "right",
      alignVertical: "top",
      borderColor: EXCEL_BORDER,
      borderStyle: "thin",
    };
  } else {
    valueCell = {
      value: value ?? "",
      type: String,
      fontWeight: options.bold ? "bold" : undefined,
      textColor: EXCEL_TEXT,
      backgroundColor: options.backgroundColor,
      align: options.align ?? "left",
      alignVertical: "top",
      wrap: options.wrap ?? false,
      borderColor: EXCEL_BORDER,
      borderStyle: "thin",
    };
  }

  return [labelCell, valueCell];
}

function buildInfrastructureExcelSheets(project: ProjectDetail): Sheet<ArrayBuffer>[] {
  const infra = project.infrastructure!;
  const reference = projectReference(project);
  const submittedOn = formatDisplayDate(project.submittedAt ?? project.createdAt);
  const numFmt = moneyFormat(project.currency);

  const nrcTotal = project.costs
    .filter((c) => c.category === "NRC")
    .reduce((sum, c) => sum + toFiniteNumber(c.amount), 0);
  const rcTotal = project.costs
    .filter((c) => c.category === "RC")
    .reduce((sum, c) => sum + toFiniteNumber(c.amount), 0);
  const grandTotal = nrcTotal + rcTotal;

  const lastCostRow = project.costs.length + 1;
  const lastBenRow = project.beneficiaries.length + 1;

  const summaryRows: Row[] = [
    [headerCell("Field"), headerCell("Value")],
    kvRow("Reference Code", reference),
    kvRow("Project Name", project.title),
    kvRow("Project Type", "Infrastructure"),
    kvRow("Program", project.programName),
    kvRow("Applicant", project.applicantName || project.applicantEmail),
    kvRow("Applicant Email", project.applicantEmail),
    kvRow("Location", project.location),
    kvRow("Currency", project.currency),
    kvRow("Submitted On", submittedOn),
    kvRow("Status", "Approved"),
    kvRow("Funds Needed By", formatDateDDMMYYYY(infra.fundsNeededBy)),
    kvRow("Additional Information", infra.additionalInfo, { wrap: true }),
    [null, null],
    sectionBannerRow(`Cost Summary (${project.currency})`, "Value"),
    kvRow("Total Non-Recurring Costs (NRC)", nrcTotal, {
      format: numFmt,
      backgroundColor: EXCEL_SUBTOTAL_BG,
      bold: true,
      formula:
        project.costs.length > 0
          ? `SUMIF(Costs!C2:C${lastCostRow},"NRC",Costs!B2:B${lastCostRow})`
          : undefined,
    }),
    kvRow("Total Recurring Costs (RC)", rcTotal, {
      format: numFmt,
      backgroundColor: EXCEL_SUBTOTAL_BG,
      bold: true,
      formula:
        project.costs.length > 0
          ? `SUMIF(Costs!C2:C${lastCostRow},"RC",Costs!B2:B${lastCostRow})`
          : undefined,
    }),
    kvRow(`Grand Total (${project.currency})`, grandTotal, {
      format: numFmt,
      backgroundColor: EXCEL_TOTAL_BG,
      bold: true,
      formula: project.costs.length > 0 ? `SUM(Costs!B2:B${lastCostRow})` : undefined,
    }),
    kvRow("Total Beneficiaries", project.beneficiaries.length, {
      format: "#,##0",
      formula: project.beneficiaries.length > 0 ? `COUNTA(Beneficiaries!A2:A${lastBenRow})` : undefined,
    }),
    [null, null],
    sectionBannerRow("Narrative Section", "Approved Response"),
    ...NARRATIVE_FIELD_KEYS.map((key) =>
      kvRow(NARRATIVE_FIELD_LABELS[key], infra[key], { wrap: true }),
    ),
  ];

  const beneficiaryRows: Row[] = [
    [
      headerCell("First Name"),
      headerCell("Surname"),
      headerCell("Additional Info"),
      headerCell("N. Family Members", "right"),
      headerCell("Age", "right"),
    ],
    ...project.beneficiaries.map((b): Row => [
      { value: b.firstname, type: String, borderColor: EXCEL_BORDER, borderStyle: "thin" },
      { value: b.surname, type: String, borderColor: EXCEL_BORDER, borderStyle: "thin" },
      { value: b.info, type: String, wrap: true, borderColor: EXCEL_BORDER, borderStyle: "thin" },
      {
        value: toFiniteNumber(b.familyMembers),
        type: Number,
        format: "#,##0",
        align: "right",
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      {
        value: toFiniteNumber(b.age),
        type: Number,
        format: "#,##0",
        align: "right",
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
    ]),
  ];

  if (project.beneficiaries.length > 0) {
    const familySum = project.beneficiaries.reduce(
      (sum, b) => sum + toFiniteNumber(b.familyMembers),
      0,
    );
    beneficiaryRows.push([
      {
        value: "Total",
        type: String,
        fontWeight: "bold",
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      {
        value: `${project.beneficiaries.length} beneficiaries`,
        type: String,
        fontWeight: "bold",
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      {
        value: "",
        type: String,
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      {
        value: familySum,
        type: Number,
        formula: `SUM(D2:D${lastBenRow})`,
        format: "#,##0",
        fontWeight: "bold",
        align: "right",
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      {
        value: "",
        type: String,
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
    ]);
  }

  const costRows: Row[] = [
    [
      headerCell("Description"),
      headerCell(`Amount (${project.currency})`, "right"),
      headerCell("Category", "center"),
    ],
    ...project.costs.map((c): Row => [
      { value: c.description, type: String, wrap: true, borderColor: EXCEL_BORDER, borderStyle: "thin" },
      {
        value: toFiniteNumber(c.amount),
        type: Number,
        format: numFmt,
        align: "right",
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      {
        value: c.category,
        type: String,
        align: "center",
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
    ]),
  ];

  if (project.costs.length > 0) {
    costRows.push(
      [
        {
          value: "Total NRC",
          type: String,
          fontWeight: "bold",
          backgroundColor: EXCEL_SUBTOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        {
          value: nrcTotal,
          type: Number,
          formula: `SUMIF(C2:C${lastCostRow},"NRC",B2:B${lastCostRow})`,
          format: numFmt,
          fontWeight: "bold",
          align: "right",
          backgroundColor: EXCEL_SUBTOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        {
          value: "NRC",
          type: String,
          fontWeight: "bold",
          align: "center",
          backgroundColor: EXCEL_SUBTOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
      ],
      [
        {
          value: "Total RC",
          type: String,
          fontWeight: "bold",
          backgroundColor: EXCEL_SUBTOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        {
          value: rcTotal,
          type: Number,
          formula: `SUMIF(C2:C${lastCostRow},"RC",B2:B${lastCostRow})`,
          format: numFmt,
          fontWeight: "bold",
          align: "right",
          backgroundColor: EXCEL_SUBTOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        {
          value: "RC",
          type: String,
          fontWeight: "bold",
          align: "center",
          backgroundColor: EXCEL_SUBTOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
      ],
      [
        {
          value: "Grand Total",
          type: String,
          fontWeight: "bold",
          backgroundColor: EXCEL_TOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        {
          value: grandTotal,
          type: Number,
          formula: `SUM(B2:B${lastCostRow})`,
          format: numFmt,
          fontWeight: "bold",
          align: "right",
          backgroundColor: EXCEL_TOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        {
          value: "",
          type: String,
          backgroundColor: EXCEL_TOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
      ],
    );
  }

  return [
    {
      sheet: "Summary",
      data: summaryRows,
      columns: [{ width: 36 }, { width: 72 }],
      stickyRowsCount: 1,
    },
    {
      sheet: "Beneficiaries",
      data: beneficiaryRows,
      columns: [{ width: 20 }, { width: 20 }, { width: 42 }, { width: 18 }, { width: 10 }],
      stickyRowsCount: 1,
    },
    {
      sheet: "Costs",
      data: costRows,
      columns: [{ width: 46 }, { width: 22 }, { width: 12 }],
      stickyRowsCount: 1,
    },
  ];
}

function buildSponsorshipExcelSheets(
  project: ProjectDetail,
  includeFxTotals: boolean,
): Sheet<ArrayBuffer>[] {
  const sponsorship = project.sponsorship;
  const students = project.sponsorshipStudents;
  const reference = projectReference(project);
  const submittedOn = formatDisplayDate(project.submittedAt ?? project.createdAt);
  const numFmt = moneyFormat(project.currency);
  const duration = sponsorship?.projectDurationMonths ?? null;
  const rateUsd = toOptionalNumber(sponsorship?.fxRateToUsd);
  const rateEur = toOptionalNumber(sponsorship?.fxRateToEur);

  const lastStudentRow = students.length + 1;
  const totalLocalCol = excelColumnLetter(9 + SPONSORSHIP_COST_KEYS.length); // U
  const totalUsdCol = excelColumnLetter(10 + SPONSORSHIP_COST_KEYS.length); // V
  const monthlyUsdCol = excelColumnLetter(11 + SPONSORSHIP_COST_KEYS.length); // W
  const totalEurCol = excelColumnLetter(12 + SPONSORSHIP_COST_KEYS.length); // X
  const monthlyEurCol = excelColumnLetter(13 + SPONSORSHIP_COST_KEYS.length); // Y

  const sumLocal = sponsorship
    ? toFiniteNumber(sponsorship.totalLocal)
    : students.reduce((sum, s) => sum + toFiniteNumber(s.totalLocal), 0);
  const sumUsd = sponsorship ? toFiniteNumber(sponsorship.totalUsd) : 0;
  const sumMonthlyUsd = sponsorship ? toOptionalNumber(sponsorship.monthlyUsd) : null;
  const sumEur = sponsorship ? toFiniteNumber(sponsorship.totalEur) : 0;
  const sumMonthlyEur = sponsorship ? toOptionalNumber(sponsorship.monthlyEur) : null;

  const summaryRows: Row[] = [
    [headerCell("Field"), headerCell("Value")],
    kvRow("Reference Code", reference),
    kvRow("Project Name", project.title),
    kvRow("Project Type", "Sponsorship"),
    kvRow("Program", project.programName),
    kvRow("Applicant", project.applicantName || project.applicantEmail),
    kvRow("Applicant Email", project.applicantEmail),
    kvRow("Location", project.location),
    kvRow("Currency", project.currency),
    kvRow("Project Duration (months)", duration, { format: "#,##0" }),
    kvRow("Submitted On", submittedOn),
    kvRow("Status", "Approved"),
    ...(includeFxTotals && sponsorship
      ? [
          kvRow(`FX Rate (1 ${project.currency} to USD)`, rateUsd, { format: "0.00000000" }),
          kvRow(`FX Rate (1 ${project.currency} to EUR)`, rateEur, { format: "0.00000000" }),
          kvRow("FX Rate Locked At", formatDisplayDate(sponsorship.fxRateLockedAt)),
        ]
      : []),
    [null, null],
    sectionBannerRow("Project Totals", "Value"),
    kvRow("Total Students", students.length, {
      format: "#,##0",
      formula: students.length > 0 ? `COUNTA(Students!A2:A${lastStudentRow})` : undefined,
    }),
    kvRow(`Total Cost (${project.currency})`, sumLocal, {
      format: numFmt,
      backgroundColor: EXCEL_TOTAL_BG,
      bold: true,
      formula:
        students.length > 0
          ? `SUM(Students!${totalLocalCol}2:${totalLocalCol}${lastStudentRow})`
          : undefined,
    }),
    ...(includeFxTotals
      ? [
          kvRow("Total Cost (USD)", sumUsd, {
            format: "$#,##0.00",
            backgroundColor: EXCEL_SUBTOTAL_BG,
            bold: true,
            formula:
              students.length > 0
                ? `SUM(Students!${totalUsdCol}2:${totalUsdCol}${lastStudentRow})`
                : undefined,
          }),
          kvRow("Monthly Cost (USD)", sumMonthlyUsd, {
            format: "$#,##0.00",
            backgroundColor: EXCEL_SUBTOTAL_BG,
            bold: true,
            formula:
              students.length > 0 && sumMonthlyUsd !== null
                ? `SUM(Students!${monthlyUsdCol}2:${monthlyUsdCol}${lastStudentRow})`
                : undefined,
          }),
          kvRow("Total Cost (EUR)", sumEur, {
            format: "€#,##0.00",
            backgroundColor: EXCEL_SUBTOTAL_BG,
            bold: true,
            formula:
              students.length > 0
                ? `SUM(Students!${totalEurCol}2:${totalEurCol}${lastStudentRow})`
                : undefined,
          }),
          kvRow("Monthly Cost (EUR)", sumMonthlyEur, {
            format: "€#,##0.00",
            backgroundColor: EXCEL_SUBTOTAL_BG,
            bold: true,
            formula:
              students.length > 0 && sumMonthlyEur !== null
                ? `SUM(Students!${monthlyEurCol}2:${monthlyEurCol}${lastStudentRow})`
                : undefined,
          }),
        ]
      : []),
    [null, null],
    sectionBannerRow("Narrative Section", "Approved Response"),
    ...NARRATIVE_FIELD_KEYS.map((key) =>
      kvRow(NARRATIVE_FIELD_LABELS[key], sponsorship?.[key] ?? "", { wrap: true }),
    ),
  ];

  const headerRow: Row = [
    headerCell("First Name"),
    headerCell("Surname"),
    headerCell("School Name"),
    headerCell("Age", "center"),
    headerCell("Grade", "center"),
    headerCell("Next Grade Date", "center"),
    headerCell("Siblings Total", "center"),
    headerCell("Siblings at Canaan", "center"),
    headerCell("Boarding", "center"),
    ...SPONSORSHIP_COST_KEYS.map((key) =>
      headerCell(`${SPONSORSHIP_COST_LABELS[key]} (${project.currency})`, "right"),
    ),
    headerCell(`Total (${project.currency})`, "right"),
    ...(includeFxTotals
      ? [
          headerCell("Total (USD)", "right"),
          headerCell("Monthly (USD)", "right"),
          headerCell("Total (EUR)", "right"),
          headerCell("Monthly (EUR)", "right"),
        ]
      : []),
  ];

  const costStartCol = excelColumnLetter(9); // J
  const costEndCol = excelColumnLetter(9 + SPONSORSHIP_COST_KEYS.length - 1); // T

  const studentRows: Row[] = [
    headerRow,
    ...students.map((student, idx): Row => {
      const rowNum = idx + 2;
      const ageVal = toOptionalNumber(student.age);
      const sibTotVal = toOptionalNumber(student.siblingsTotal);
      const sibCanVal = toOptionalNumber(student.siblingsAtCanaan);
      const monthlyUsdVal = toOptionalNumber(student.monthlyUsd);
      const monthlyEurVal = toOptionalNumber(student.monthlyEur);

      return [
        { value: student.firstname, type: String, borderColor: EXCEL_BORDER, borderStyle: "thin" },
        { value: student.surname, type: String, borderColor: EXCEL_BORDER, borderStyle: "thin" },
        {
          value: student.schoolName,
          type: String,
          wrap: true,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        ageVal !== null
          ? {
              value: ageVal,
              type: Number,
              format: "#,##0",
              align: "center",
              borderColor: EXCEL_BORDER,
              borderStyle: "thin",
            }
          : { value: "", type: String, align: "center", borderColor: EXCEL_BORDER, borderStyle: "thin" },
        {
          value: student.grade,
          type: String,
          align: "center",
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        {
          value: formatDateDDMMYYYY(student.nextGradeDate),
          type: String,
          align: "center",
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        sibTotVal !== null
          ? {
              value: sibTotVal,
              type: Number,
              format: "#,##0",
              align: "center",
              borderColor: EXCEL_BORDER,
              borderStyle: "thin",
            }
          : { value: "", type: String, align: "center", borderColor: EXCEL_BORDER, borderStyle: "thin" },
        sibCanVal !== null
          ? {
              value: sibCanVal,
              type: Number,
              format: "#,##0",
              align: "center",
              borderColor: EXCEL_BORDER,
              borderStyle: "thin",
            }
          : { value: "", type: String, align: "center", borderColor: EXCEL_BORDER, borderStyle: "thin" },
        {
          value: student.isBoarding ? "Yes" : "No",
          type: String,
          align: "center",
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        ...SPONSORSHIP_COST_KEYS.map((key): Cell => ({
          value: toFiniteNumber(student[key]),
          type: Number,
          format: numFmt,
          align: "right",
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        })),
        {
          value: toFiniteNumber(student.totalLocal),
          type: Number,
          formula: `SUM(${costStartCol}${rowNum}:${costEndCol}${rowNum})`,
          format: numFmt,
          fontWeight: "bold",
          align: "right",
          backgroundColor: EXCEL_SUBTOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        },
        ...(includeFxTotals
          ? [
              {
                value: toFiniteNumber(student.totalUsd),
                type: Number,
                ...(rateUsd ? { formula: `ROUND(${totalLocalCol}${rowNum}*${rateUsd},2)` } : {}),
                format: "$#,##0.00",
                align: "right",
                borderColor: EXCEL_BORDER,
                borderStyle: "thin",
              } as Cell,
              monthlyUsdVal !== null
                ? ({
                    value: monthlyUsdVal,
                    type: Number,
                    ...(duration && duration >= 1
                      ? { formula: `ROUND(${totalUsdCol}${rowNum}/${duration},2)` }
                      : {}),
                    format: "$#,##0.00",
                    align: "right",
                    borderColor: EXCEL_BORDER,
                    borderStyle: "thin",
                  } as Cell)
                : ({
                    value: "",
                    type: String,
                    align: "right",
                    borderColor: EXCEL_BORDER,
                    borderStyle: "thin",
                  } as Cell),
              {
                value: toFiniteNumber(student.totalEur),
                type: Number,
                ...(rateEur ? { formula: `ROUND(${totalLocalCol}${rowNum}*${rateEur},2)` } : {}),
                format: "€#,##0.00",
                align: "right",
                borderColor: EXCEL_BORDER,
                borderStyle: "thin",
              } as Cell,
              monthlyEurVal !== null
                ? ({
                    value: monthlyEurVal,
                    type: Number,
                    ...(duration && duration >= 1
                      ? { formula: `ROUND(${totalEurCol}${rowNum}/${duration},2)` }
                      : {}),
                    format: "€#,##0.00",
                    align: "right",
                    borderColor: EXCEL_BORDER,
                    borderStyle: "thin",
                  } as Cell)
                : ({
                    value: "",
                    type: String,
                    align: "right",
                    borderColor: EXCEL_BORDER,
                    borderStyle: "thin",
                  } as Cell),
            ]
          : []),
      ];
    }),
  ];

  if (students.length > 0) {
    const emptyTotalCell: Cell = {
      value: "",
      type: String,
      backgroundColor: EXCEL_TOTAL_BG,
      borderColor: EXCEL_BORDER,
      borderStyle: "thin",
    };

    studentRows.push([
      {
        value: "Totals",
        type: String,
        fontWeight: "bold",
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      {
        value: `${students.length} students`,
        type: String,
        fontWeight: "bold",
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      emptyTotalCell,
      emptyTotalCell,
      emptyTotalCell,
      emptyTotalCell,
      emptyTotalCell,
      emptyTotalCell,
      emptyTotalCell,
      ...SPONSORSHIP_COST_KEYS.map((key, idx): Cell => {
        const col = excelColumnLetter(9 + idx);
        const sum = students.reduce((acc, s) => acc + toFiniteNumber(s[key]), 0);
        return {
          value: sum,
          type: Number,
          formula: `SUM(${col}2:${col}${lastStudentRow})`,
          format: numFmt,
          fontWeight: "bold",
          align: "right",
          backgroundColor: EXCEL_TOTAL_BG,
          borderColor: EXCEL_BORDER,
          borderStyle: "thin",
        };
      }),
      {
        value: students.reduce((acc, s) => acc + toFiniteNumber(s.totalLocal), 0),
        type: Number,
        formula: `SUM(${totalLocalCol}2:${totalLocalCol}${lastStudentRow})`,
        format: numFmt,
        fontWeight: "bold",
        align: "right",
        backgroundColor: EXCEL_TOTAL_BG,
        borderColor: EXCEL_BORDER,
        borderStyle: "thin",
      },
      ...(includeFxTotals
        ? [
            {
              value: students.reduce((acc, s) => acc + toFiniteNumber(s.totalUsd), 0),
              type: Number,
              formula: `SUM(${totalUsdCol}2:${totalUsdCol}${lastStudentRow})`,
              format: "$#,##0.00",
              fontWeight: "bold",
              align: "right",
              backgroundColor: EXCEL_TOTAL_BG,
              borderColor: EXCEL_BORDER,
              borderStyle: "thin",
            } as Cell,
            {
              value: students.reduce((acc, s) => acc + toFiniteNumber(s.monthlyUsd), 0),
              type: Number,
              formula: `SUM(${monthlyUsdCol}2:${monthlyUsdCol}${lastStudentRow})`,
              format: "$#,##0.00",
              fontWeight: "bold",
              align: "right",
              backgroundColor: EXCEL_TOTAL_BG,
              borderColor: EXCEL_BORDER,
              borderStyle: "thin",
            } as Cell,
            {
              value: students.reduce((acc, s) => acc + toFiniteNumber(s.totalEur), 0),
              type: Number,
              formula: `SUM(${totalEurCol}2:${totalEurCol}${lastStudentRow})`,
              format: "€#,##0.00",
              fontWeight: "bold",
              align: "right",
              backgroundColor: EXCEL_TOTAL_BG,
              borderColor: EXCEL_BORDER,
              borderStyle: "thin",
            } as Cell,
            {
              value: students.reduce((acc, s) => acc + toFiniteNumber(s.monthlyEur), 0),
              type: Number,
              formula: `SUM(${monthlyEurCol}2:${monthlyEurCol}${lastStudentRow})`,
              format: "€#,##0.00",
              fontWeight: "bold",
              align: "right",
              backgroundColor: EXCEL_TOTAL_BG,
              borderColor: EXCEL_BORDER,
              borderStyle: "thin",
            } as Cell,
          ]
        : []),
    ]);
  }

  const studentColumns: { width?: number }[] = [
    { width: 16 },
    { width: 16 },
    { width: 26 },
    { width: 8 },
    { width: 8 },
    { width: 15 },
    { width: 13 },
    { width: 16 },
    { width: 10 },
    ...SPONSORSHIP_COST_KEYS.map(() => ({ width: 18 })),
    { width: 18 },
    ...(includeFxTotals ? [{ width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }] : []),
  ];

  return [
    {
      sheet: "Summary",
      data: summaryRows,
      columns: [{ width: 34 }, { width: 72 }],
      stickyRowsCount: 1,
    },
    {
      sheet: "Students",
      data: studentRows,
      columns: studentColumns,
      stickyRowsCount: 1,
    },
  ];
}

/**
 * Serializes an approved export model to a styled multi-sheet Excel (.xlsx) workbook.
 */
export async function serializeExportToXlsx(model: ProjectExportModel): Promise<Uint8Array> {
  const sheets =
    model.projectType === "infrastructure"
      ? buildInfrastructureExcelSheets(model.sourceProject)
      : buildSponsorshipExcelSheets(model.sourceProject, model.includeFxTotals);

  const buffer = writeXlsxFile(sheets);
  const arrayBuffer = await buffer.toArrayBuffer();
  return new Uint8Array(arrayBuffer);
}
