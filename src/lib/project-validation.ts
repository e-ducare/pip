export const NARRATIVE_FIELD_KEYS = [
  "situation",
  "risk",
  "goal",
  "mission",
  "change",
  "sustainability",
] as const;

export type NarrativeFieldKey = (typeof NARRATIVE_FIELD_KEYS)[number];

export const REVIEW_FIELD_KEYS = [
  ...NARRATIVE_FIELD_KEYS,
  "beneficiaries",
  "costs",
  "fundsNeededBy",
  "additionalInfo",
] as const;

export type ReviewFieldKey = (typeof REVIEW_FIELD_KEYS)[number];
export type ProjectType = "infrastructure" | "sponsorship";
export type ProjectStatus = "in_progress" | "submitted" | "needs_revision" | "approved";
export type ReviewStatus = "pending" | "approved" | "changes_requested";
export type ReviewOutcome = "in_progress" | "needs_revision" | "approved";
export type CostCategory = "NRC" | "RC";
export const PROJECT_CURRENCIES = ["VND", "TZS", "USD", "EUR"] as const;
export type ProjectCurrency = (typeof PROJECT_CURRENCIES)[number];

export const CURRENCY_META: Record<
  ProjectCurrency,
  { label: string; placeholder: string; step: string; decimals: number }
> = {
  VND: { label: "Vietnamese Dong (VND)", placeholder: "₫ 0", step: "1", decimals: 0 },
  TZS: { label: "Tanzanian Shilling (TZS)", placeholder: "TZS 0", step: "1", decimals: 0 },
  USD: { label: "US Dollar (USD)", placeholder: "$ 0.00", step: "0.01", decimals: 2 },
  EUR: { label: "Euro (EUR)", placeholder: "€ 0.00", step: "0.01", decimals: 2 },
};

export const SPONSORSHIP_BASE_HEADER_FIELD_KEYS = [
  "title",
  "location",
  "projectDurationMonths",
] as const;

export type SponsorshipBaseHeaderFieldKey = (typeof SPONSORSHIP_BASE_HEADER_FIELD_KEYS)[number];

export const SPONSORSHIP_HEADER_FIELD_KEYS = [
  ...SPONSORSHIP_BASE_HEADER_FIELD_KEYS,
  ...NARRATIVE_FIELD_KEYS,
] as const;

export type SponsorshipHeaderFieldKey = (typeof SPONSORSHIP_HEADER_FIELD_KEYS)[number];

export const SPONSORSHIP_HEADER_FIELD_LABELS: Record<SponsorshipHeaderFieldKey, string> = {
  title: "Project Name",
  location: "Location",
  projectDurationMonths: "Project Duration (months)",
  situation: "The situation",
  risk: "The risk",
  goal: "The goal",
  mission: "E-ducare's mission adherence",
  change: "What are we changing",
  sustainability: "Sustainability / compliance",
};

export type ValidatedSponsorshipHeaderReviewItem = {
  fieldKey: SponsorshipHeaderFieldKey;
  status: ReviewStatus;
  feedback: string;
  isLocked: boolean;
};

export type ValidatedSponsorshipStudentReviewItem = {
  studentId: string;
  status: ReviewStatus;
  feedback: string;
  isLocked: boolean;
};

export type ValidatedSponsorshipReviewResult = {
  headerItems: ValidatedSponsorshipHeaderReviewItem[];
  studentItems: ValidatedSponsorshipStudentReviewItem[];
  outcome: ReviewOutcome;
};

export type ValidatedSponsorshipStudentUpdate = ValidatedSponsorshipStudent & {
  id: string;
};

export type ValidatedSponsorshipRevisionData = {
  title?: string;
  location?: string;
  projectDurationMonths?: number | null;
  situation?: string;
  risk?: string;
  goal?: string;
  mission?: string;
  change?: string;
  sustainability?: string;
  updatedStudents: ValidatedSponsorshipStudentUpdate[];
  deletedStudentIds: string[];
};

export const SPONSORSHIP_COST_KEYS = [
  "costSchoolFee",
  "costUniformClothes",
  "costGirlsNeeds",
  "costHealthInsurance",
  "costStationaryBooks",
  "costTransportation",
  "costPocketMoney",
  "costNationalExams",
  "costFood",
  "costCare",
  "costOther",
] as const;

export type SponsorshipCostKey = (typeof SPONSORSHIP_COST_KEYS)[number];

export const SPONSORSHIP_COST_LABELS: Record<SponsorshipCostKey, string> = {
  costSchoolFee: "School Fee",
  costUniformClothes: "Uniform / Clothes",
  costGirlsNeeds: "Girls' Needs",
  costHealthInsurance: "Health Insurance",
  costStationaryBooks: "Stationary / Books",
  costTransportation: "Transportation",
  costPocketMoney: "Pocket Money",
  costNationalExams: "National Exams",
  costFood: "Food Costs",
  costCare: "Care Costs",
  costOther: "Other",
};

export type ValidatedInfrastructureDraft = {
  programId: string;
  projectType: "infrastructure";
  title: string;
  location: string;
  currency: ProjectCurrency;
  situation: string;
  risk: string;
  goal: string;
  mission: string;
  change: string;
  sustainability: string;
  fundsNeededBy: string | null;
  additionalInfo: string;
  beneficiaries: ValidatedBeneficiary[];
  costs: ValidatedProjectCost[];
};

export type ValidatedSponsorshipStudent = {
  firstname: string;
  surname: string;
  schoolName: string;
  age: number | null;
  grade: string;
  nextGradeDate: string | null;
  siblingsTotal: number | null;
  siblingsAtCanaan: number | null;
  isBoarding: boolean;
} & Record<SponsorshipCostKey, string>;

export type ValidatedSponsorshipSubmission = {
  programId: string;
  projectType: "sponsorship";
  title: string;
  location: string;
  currency: ProjectCurrency;
  projectDurationMonths: number | null;
  situation: string;
  risk: string;
  goal: string;
  mission: string;
  change: string;
  sustainability: string;
  students: ValidatedSponsorshipStudent[];
};

export type SponsorshipStudentTotals = {
  totalLocal: string;
  totalUsd: string;
  monthlyUsd: string | null;
  totalEur: string;
  monthlyEur: string | null;
};

export type SponsorshipProjectTotals = SponsorshipStudentTotals & {
  perStudent: SponsorshipStudentTotals[];
};

export function isProjectCurrency(value: unknown): value is ProjectCurrency {
  return typeof value === "string" && (PROJECT_CURRENCIES as readonly string[]).includes(value);
}

export type ValidatedBeneficiary = {
  firstname: string;
  surname: string;
  additionalInfo: string | null;
  familyMembers: number;
  age: number;
};

export type ValidatedProjectCost = {
  description: string;
  amount: string;
  category: CostCategory;
};

export type ValidatedInfrastructureSubmission = {
  programId: string;
  projectType: "infrastructure";
  title: string;
  location: string;
  currency: ProjectCurrency;
  situation: string;
  risk: string;
  goal: string;
  mission: string;
  change: string;
  sustainability: string;
  fundsNeededBy: string;
  additionalInfo: string;
  beneficiaries: ValidatedBeneficiary[];
  costs: ValidatedProjectCost[];
};

export type ValidatedReviewItem = {
  fieldKey: ReviewFieldKey;
  status: "approved" | "changes_requested";
  feedback: string;
  isLocked: boolean;
};

export type ValidatedReviewSubmission = {
  items: ValidatedReviewItem[];
  outcome: "needs_revision" | "approved";
};

export type InfrastructureScalarFieldKey = NarrativeFieldKey | "fundsNeededBy" | "additionalInfo";

export type ValidatedRevisionData = {
  infrastructureFields: Partial<Record<InfrastructureScalarFieldKey, string>>;
  beneficiaries?: ValidatedBeneficiary[];
  costs?: ValidatedProjectCost[];
};

export type ValidationResult<T> = { ok: true; data: T } | { ok: false; error: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_COST_AMOUNT = 9_999_999_999.99;

export const NARRATIVE_FIELD_LABELS: Record<NarrativeFieldKey, string> = {
  situation: "The situation",
  risk: "The risk",
  goal: "The goal",
  mission: "E-ducare's mission adherence",
  change: "What are we changing",
  sustainability: "Sustainability / compliance",
};

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isEmptyScalar(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  return false;
}

function parseStrictInteger(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^-?\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function parseNonNegativeDecimalResult(
  value: unknown,
): { ok: true; value: string } | { ok: false; reason: string } {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return { ok: false, reason: "must be a valid number." };
    if (value < 0) return { ok: false, reason: "cannot be negative." };
    if (value > MAX_COST_AMOUNT) {
      return { ok: false, reason: "exceeds the maximum allowed amount (9,999,999,999.99)." };
    }
    return { ok: true, value: value.toFixed(2) };
  }

  if (typeof value === "string") {
    const raw = value.trim();
    if (/^-\d+(\.\d+)?$/.test(raw)) {
      return { ok: false, reason: "cannot be negative." };
    }
    if (/^\d+\.\d{3,}$/.test(raw)) {
      return { ok: false, reason: "can have at most 2 decimal places." };
    }
    if (/^\.\d+$/.test(raw)) {
      return { ok: false, reason: "must include a leading zero (e.g., 0.50)." };
    }
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
      return { ok: false, reason: "must be a valid number." };
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return { ok: false, reason: "must be a valid number." };
    if (parsed > MAX_COST_AMOUNT) {
      return { ok: false, reason: "exceeds the maximum allowed amount (9,999,999,999.99)." };
    }
    return { ok: true, value: parsed.toFixed(2) };
  }

  return { ok: false, reason: "must be a valid number." };
}

export function isAllowedCurrencyInput(value: string): boolean {
  return value === "" || /^\d*(\.\d{0,2})?$/.test(value);
}

function parseNonNegativeDecimal(value: unknown): string | null {
  const result = parseNonNegativeDecimalResult(value);
  return result.ok ? result.value : null;
}

export function validateBeneficiaries(
  input: unknown,
  { requireNonEmpty = false }: { requireNonEmpty?: boolean } = {},
): ValidationResult<ValidatedBeneficiary[]> {
  if (input === undefined || input === null) {
    if (requireNonEmpty) return { ok: false, error: "Add at least one beneficiary." };
    return { ok: true, data: [] };
  }
  if (!Array.isArray(input)) {
    return { ok: false, error: "Beneficiaries must be a list." };
  }

  const results: ValidatedBeneficiary[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const row = asRecord(input[index]);
    if (!row) return { ok: false, error: `Beneficiary row ${index + 1} is invalid.` };

    const firstname = readTrimmedString(row.firstname ?? row.firstName);
    const surname = readTrimmedString(row.surname ?? row.lastName);
    const info = readTrimmedString(row.info ?? row.additionalInfo);
    const familyRaw = row.familyMembers;
    const ageRaw = row.age;

    const isBlankRow =
      !firstname && !surname && !info && isEmptyScalar(familyRaw) && isEmptyScalar(ageRaw);

    if (isBlankRow) continue;

    if (!firstname) {
      return { ok: false, error: `Beneficiary row ${index + 1} is missing a first name.` };
    }
    if (!surname) {
      return { ok: false, error: `Beneficiary row ${index + 1} is missing a surname.` };
    }

    const familyMembers = parseStrictInteger(familyRaw);
    if (familyMembers === null || familyMembers < 1) {
      return {
        ok: false,
        error: `Beneficiary row ${index + 1} must have at least 1 family member.`,
      };
    }

    const age = parseStrictInteger(ageRaw);
    if (age === null || age < 0 || age > 117) {
      return {
        ok: false,
        error: `Beneficiary row ${index + 1} must have an age between 0 and 117.`,
      };
    }

    results.push({
      firstname,
      surname,
      additionalInfo: info || null,
      familyMembers,
      age,
    });
  }

  if (requireNonEmpty && results.length === 0) {
    return { ok: false, error: "Add at least one beneficiary." };
  }

  return { ok: true, data: results };
}

export function validateProjectCosts(
  input: unknown,
  { requireNonEmpty = false }: { requireNonEmpty?: boolean } = {},
): ValidationResult<ValidatedProjectCost[]> {
  if (input === undefined || input === null) {
    if (requireNonEmpty) return { ok: false, error: "Add at least one projected cost item." };
    return { ok: true, data: [] };
  }
  if (!Array.isArray(input)) {
    return { ok: false, error: "Projected costs must be a list." };
  }

  const results: ValidatedProjectCost[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const row = asRecord(input[index]);
    if (!row) return { ok: false, error: `Cost row ${index + 1} is invalid.` };

    const description = readTrimmedString(row.description);
    const amountRaw = row.amount;
    const category = readTrimmedString(row.category);

    // Starter rows default category to "NRC", so treat a row with no description or amount as blank.
    const isBlankRow = !description && isEmptyScalar(amountRaw);

    if (isBlankRow) continue;

    if (!description) {
      return { ok: false, error: `Cost row ${index + 1} is missing a description.` };
    }

    const amountResult = parseNonNegativeDecimalResult(amountRaw);
    if (!amountResult.ok) {
      return {
        ok: false,
        error: `Cost row ${index + 1} amount ${amountResult.reason}`,
      };
    }

    if (category !== "NRC" && category !== "RC") {
      return {
        ok: false,
        error: `Cost row ${index + 1} must specify NRC or RC.`,
      };
    }

    results.push({
      description,
      amount: amountResult.value,
      category,
    });
  }

  if (requireNonEmpty && results.length === 0) {
    return { ok: false, error: "Add at least one projected cost item." };
  }

  return { ok: true, data: results };
}

export function validateInfrastructureSubmission(
  input: unknown,
): ValidationResult<ValidatedInfrastructureSubmission> {
  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid submission data." };

  const programId = readTrimmedString(body.programId);
  if (!isUuid(programId)) {
    return { ok: false, error: "Select a valid program." };
  }

  const projectType = readTrimmedString(body.projectType || "infrastructure");
  if (projectType !== "infrastructure") {
    return { ok: false, error: "Only infrastructure project submissions are supported." };
  }

  const title = readTrimmedString(body.title);
  if (!title) {
    return { ok: false, error: "Enter a project name." };
  }

  const location = readTrimmedString(body.location);
  if (!location) {
    return { ok: false, error: "Enter a project location." };
  }

  const rawCurrency = body.currency === undefined ? "USD" : readTrimmedString(body.currency);
  if (!isProjectCurrency(rawCurrency)) {
    return { ok: false, error: "Select a valid currency (VND, TZS, USD, or EUR)." };
  }

  const narrativeValues = {} as Record<NarrativeFieldKey, string>;
  for (const key of NARRATIVE_FIELD_KEYS) {
    const value = readTrimmedString(body[key]);
    if (!value) {
      return { ok: false, error: `Enter "${NARRATIVE_FIELD_LABELS[key]}".` };
    }
    narrativeValues[key] = value;
  }

  const fundsNeededBy = readTrimmedString(body.fundsNeededBy);
  if (!isValidIsoDate(fundsNeededBy)) {
    return { ok: false, error: "Select a valid date for when funds are needed." };
  }

  const additionalInfo = readTrimmedString(body.additionalInfo);

  const beneficiariesResult = validateBeneficiaries(body.people ?? body.beneficiaries);
  if (!beneficiariesResult.ok) return beneficiariesResult;

  const costsResult = validateProjectCosts(body.costs);
  if (!costsResult.ok) return costsResult;

  return {
    ok: true,
    data: {
      programId,
      projectType: "infrastructure",
      title,
      location,
      currency: rawCurrency,
      ...narrativeValues,
      fundsNeededBy,
      additionalInfo,
      beneficiaries: beneficiariesResult.data,
      costs: costsResult.data,
    },
  };
}

export function isFutureIsoDate(value: string, todayIso?: string): boolean {
  if (!isValidIsoDate(value)) return false;
  const now = new Date();
  const fallbackToday = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")}`;
  return value > (todayIso ?? fallbackToday);
}

export function formatDateDDMMYYYY(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const match = ISO_DATE_PATTERN.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function roundMoney(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "0.00";
  return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2);
}

export function calculateSponsorshipTotals(
  students: Array<Record<SponsorshipCostKey, string | number>>,
  fxRates: { rateToUsd: number; rateToEur: number },
  projectDurationMonths: number | null,
): SponsorshipProjectTotals {
  const validDuration =
    projectDurationMonths !== null && projectDurationMonths >= 1 ? projectDurationMonths : null;

  let projectLocal = 0;
  let projectUsd = 0;
  let projectEur = 0;
  let projectMonthlyUsd = 0;
  let projectMonthlyEur = 0;

  const perStudent: SponsorshipStudentTotals[] = students.map((student) => {
    const localSum = SPONSORSHIP_COST_KEYS.reduce((sum, key) => {
      const value = Number(student[key]);
      return sum + (Number.isFinite(value) && value >= 0 ? value : 0);
    }, 0);

    const totalUsdNum = Number(roundMoney(localSum * fxRates.rateToUsd));
    const totalEurNum = Number(roundMoney(localSum * fxRates.rateToEur));
    const monthlyUsdStr = validDuration ? roundMoney(totalUsdNum / validDuration) : null;
    const monthlyEurStr = validDuration ? roundMoney(totalEurNum / validDuration) : null;

    projectLocal += localSum;
    projectUsd += totalUsdNum;
    projectEur += totalEurNum;
    if (monthlyUsdStr !== null) projectMonthlyUsd += Number(monthlyUsdStr);
    if (monthlyEurStr !== null) projectMonthlyEur += Number(monthlyEurStr);

    return {
      totalLocal: roundMoney(localSum),
      totalUsd: roundMoney(totalUsdNum),
      monthlyUsd: monthlyUsdStr,
      totalEur: roundMoney(totalEurNum),
      monthlyEur: monthlyEurStr,
    };
  });

  return {
    totalLocal: roundMoney(projectLocal),
    totalUsd: roundMoney(projectUsd),
    monthlyUsd: validDuration ? roundMoney(projectMonthlyUsd) : null,
    totalEur: roundMoney(projectEur),
    monthlyEur: validDuration ? roundMoney(projectMonthlyEur) : null,
    perStudent,
  };
}

export function validateInfrastructureDraft(
  input: unknown,
): ValidationResult<ValidatedInfrastructureDraft> {
  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid submission data." };

  const programId = readTrimmedString(body.programId);
  if (!isUuid(programId)) {
    return { ok: false, error: "Select a valid program." };
  }

  const title = readTrimmedString(body.title);
  if (!title) {
    return { ok: false, error: "Project Name must be filled before Saving the form" };
  }

  const location = readTrimmedString(body.location);
  const rawCurrency = body.currency === undefined ? "USD" : readTrimmedString(body.currency);
  if (!isProjectCurrency(rawCurrency)) {
    return { ok: false, error: "Select a valid currency (VND, TZS, USD, or EUR)." };
  }

  const narrativeValues = {} as Record<NarrativeFieldKey, string>;
  for (const key of NARRATIVE_FIELD_KEYS) {
    narrativeValues[key] = readTrimmedString(body[key]);
  }

  const rawDate = readTrimmedString(body.fundsNeededBy);
  let fundsNeededBy: string | null = null;
  if (rawDate) {
    if (!isValidIsoDate(rawDate)) {
      return { ok: false, error: "Select a valid date for when funds are needed." };
    }
    fundsNeededBy = rawDate;
  }

  const additionalInfo = readTrimmedString(body.additionalInfo);

  // In draft mode, skip blank or incomplete rows rather than blocking Save & Exit.
  const beneficiaries: ValidatedBeneficiary[] = [];
  const rawPeople = body.people ?? body.beneficiaries;
  if (Array.isArray(rawPeople)) {
    for (const entry of rawPeople) {
      const row = asRecord(entry);
      if (!row) continue;
      const firstname = readTrimmedString(row.firstname ?? row.firstName);
      const surname = readTrimmedString(row.surname ?? row.lastName);
      const info = readTrimmedString(row.info ?? row.additionalInfo);
      const familyMembers = parseStrictInteger(row.familyMembers);
      const age = parseStrictInteger(row.age);
      if (
        firstname &&
        surname &&
        familyMembers !== null &&
        familyMembers >= 1 &&
        age !== null &&
        age >= 0 &&
        age <= 117
      ) {
        beneficiaries.push({
          firstname,
          surname,
          additionalInfo: info || null,
          familyMembers,
          age,
        });
      }
    }
  }

  const costs: ValidatedProjectCost[] = [];
  if (Array.isArray(body.costs)) {
    for (const entry of body.costs) {
      const row = asRecord(entry);
      if (!row) continue;
      const description = readTrimmedString(row.description);
      const amount = parseNonNegativeDecimal(row.amount);
      const category = readTrimmedString(row.category);
      if (description && amount !== null && (category === "NRC" || category === "RC")) {
        costs.push({ description, amount, category });
      }
    }
  }

  return {
    ok: true,
    data: {
      programId,
      projectType: "infrastructure",
      title,
      location,
      currency: rawCurrency,
      ...narrativeValues,
      fundsNeededBy,
      additionalInfo,
      beneficiaries,
      costs,
    },
  };
}

export function validateSponsorshipSubmission(
  input: unknown,
  mode: "in_progress" | "submitted",
  options: { todayIso?: string } = {},
): ValidationResult<ValidatedSponsorshipSubmission> {
  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid submission data." };

  const programId = readTrimmedString(body.programId);
  if (!isUuid(programId)) {
    return { ok: false, error: "Select a valid program." };
  }

  const title = readTrimmedString(body.title);
  if (!title) {
    return {
      ok: false,
      error:
        mode === "in_progress"
          ? "Project Name must be filled before Saving the form"
          : "Project Name is required before submitting.",
    };
  }

  const location = readTrimmedString(body.location);
  const rawCurrency = body.currency === undefined ? "USD" : readTrimmedString(body.currency);
  if (!isProjectCurrency(rawCurrency)) {
    return { ok: false, error: "Select a valid currency (VND, TZS, USD, or EUR)." };
  }

  let projectDurationMonths: number | null = null;
  if (!isEmptyScalar(body.projectDurationMonths)) {
    const parsedDuration = parseStrictInteger(body.projectDurationMonths);
    if (parsedDuration === null || parsedDuration < 1) {
      return { ok: false, error: "Project Duration must be a whole number of at least 1 month." };
    }
    projectDurationMonths = parsedDuration;
  } else if (mode === "submitted") {
    return { ok: false, error: "Enter a Project Duration (in months, at least 1)." };
  }

  const narrativeValues = {} as Record<NarrativeFieldKey, string>;
  for (const fieldKey of NARRATIVE_FIELD_KEYS) {
    const value = readTrimmedString(body[fieldKey]);
    if (mode === "submitted" && !value) {
      return { ok: false, error: `Please complete "${NARRATIVE_FIELD_LABELS[fieldKey]}".` };
    }
    narrativeValues[fieldKey] = value;
  }

  const rawStudents = body.students;
  if (rawStudents !== undefined && rawStudents !== null && !Array.isArray(rawStudents)) {
    return { ok: false, error: "Students must be a list." };
  }

  const students: ValidatedSponsorshipStudent[] = [];
  const entries = Array.isArray(rawStudents) ? rawStudents : [];

  for (let index = 0; index < entries.length; index += 1) {
    const row = asRecord(entries[index]);
    if (!row) return { ok: false, error: `Student row ${index + 1} is invalid.` };

    const firstname = readTrimmedString(row.firstname);
    const surname = readTrimmedString(row.surname);
    const schoolName = readTrimmedString(row.schoolName);
    const grade = readTrimmedString(row.grade);
    const rawNextGradeDate = readTrimmedString(row.nextGradeDate);
    const hasAnyCost = SPONSORSHIP_COST_KEYS.some((key) => !isEmptyScalar(row[key]));

    const isBlankRow =
      !firstname &&
      !surname &&
      !schoolName &&
      isEmptyScalar(row.age) &&
      !grade &&
      !rawNextGradeDate &&
      isEmptyScalar(row.siblingsTotal) &&
      isEmptyScalar(row.siblingsAtCanaan) &&
      !hasAnyCost;

    if (isBlankRow) continue;

    const parsed = parseSingleSponsorshipStudent(row, `Student row ${index + 1}`, mode, options);
    if (!parsed.ok) return parsed;
    students.push(parsed.data);
  }

  return {
    ok: true,
    data: {
      programId,
      projectType: "sponsorship",
      title,
      location,
      currency: rawCurrency,
      projectDurationMonths,
      ...narrativeValues,
      students,
    },
  };
}

export type ValidatedReviewDraftItem = {
  fieldKey: ReviewFieldKey;
  status: ReviewStatus;
  feedback: string;
  isLocked: boolean;
};

export function validateSponsorshipReviewSubmission(
  input: unknown,
  studentIds: readonly string[],
  priorLockedHeaderKeys: ReadonlySet<SponsorshipHeaderFieldKey>,
  priorLockedStudentIds: ReadonlySet<string>,
): ValidationResult<ValidatedSponsorshipReviewResult> {
  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid review payload." };

  const headerDecisions = asRecord(body.headerDecisions);
  if (!headerDecisions) return { ok: false, error: "Header field decisions are required." };

  const studentDecisions = asRecord(body.studentDecisions) ?? {};

  const headerItems: ValidatedSponsorshipHeaderReviewItem[] = [];
  for (const fieldKey of SPONSORSHIP_HEADER_FIELD_KEYS) {
    if (priorLockedHeaderKeys.has(fieldKey)) {
      headerItems.push({ fieldKey, status: "approved", feedback: "", isLocked: true });
      continue;
    }

    const decision = asRecord(headerDecisions[fieldKey]);
    if (!decision) {
      return {
        ok: false,
        error: `Select Approve or Request changes for "${SPONSORSHIP_HEADER_FIELD_LABELS[fieldKey]}".`,
      };
    }

    const status = readTrimmedString(decision.status);
    if (status !== "approved" && status !== "changes_requested") {
      return {
        ok: false,
        error: `Decision for "${SPONSORSHIP_HEADER_FIELD_LABELS[fieldKey]}" must be approved or changes_requested.`,
      };
    }

    const feedback = readTrimmedString(decision.feedback);
    if (status === "changes_requested" && !feedback) {
      return {
        ok: false,
        error: `Provide feedback explaining the requested changes for "${SPONSORSHIP_HEADER_FIELD_LABELS[fieldKey]}".`,
      };
    }

    headerItems.push({
      fieldKey,
      status,
      feedback: status === "changes_requested" ? feedback : "",
      isLocked: false,
    });
  }

  const studentItems: ValidatedSponsorshipStudentReviewItem[] = [];
  for (let index = 0; index < studentIds.length; index += 1) {
    const studentId = studentIds[index];
    if (priorLockedStudentIds.has(studentId)) {
      studentItems.push({ studentId, status: "approved", feedback: "", isLocked: true });
      continue;
    }

    const decision = asRecord(studentDecisions[studentId]);
    if (!decision) {
      return {
        ok: false,
        error: `Select Approve or Request changes for student row ${index + 1}.`,
      };
    }

    const status = readTrimmedString(decision.status);
    if (status !== "approved" && status !== "changes_requested") {
      return {
        ok: false,
        error: `Decision for student row ${index + 1} must be approved or changes_requested.`,
      };
    }

    const feedback = readTrimmedString(decision.feedback);
    if (status === "changes_requested" && !feedback) {
      return {
        ok: false,
        error: `Provide feedback explaining the requested changes for student row ${index + 1}.`,
      };
    }

    studentItems.push({
      studentId,
      status,
      feedback: status === "changes_requested" ? feedback : "",
      isLocked: false,
    });
  }

  const hasRejections =
    headerItems.some((item) => item.status === "changes_requested") ||
    studentItems.some((item) => item.status === "changes_requested");

  return {
    ok: true,
    data: {
      headerItems,
      studentItems,
      outcome: hasRejections ? "needs_revision" : "approved",
    },
  };
}

export function validateSponsorshipReviewDraft(
  input: unknown,
  studentIds: readonly string[],
  priorLockedHeaderKeys: ReadonlySet<SponsorshipHeaderFieldKey>,
  priorLockedStudentIds: ReadonlySet<string>,
): ValidationResult<ValidatedSponsorshipReviewResult> {
  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid review payload." };

  const headerDecisions = asRecord(body.headerDecisions) ?? {};
  const studentDecisions = asRecord(body.studentDecisions) ?? {};

  const headerItems: ValidatedSponsorshipHeaderReviewItem[] = [];
  for (const fieldKey of SPONSORSHIP_HEADER_FIELD_KEYS) {
    if (priorLockedHeaderKeys.has(fieldKey)) {
      headerItems.push({ fieldKey, status: "approved", feedback: "", isLocked: true });
      continue;
    }

    const decision = asRecord(headerDecisions[fieldKey]);
    const rawStatus = decision ? readTrimmedString(decision.status) : "pending";
    const status: ReviewStatus =
      rawStatus === "approved" || rawStatus === "changes_requested" ? rawStatus : "pending";
    const feedback = decision ? readTrimmedString(decision.feedback) : "";

    if (status === "changes_requested" && !feedback) {
      return {
        ok: false,
        error: `Add a written reason for "${SPONSORSHIP_HEADER_FIELD_LABELS[fieldKey]}" marked as changes requested before saving.`,
      };
    }

    headerItems.push({
      fieldKey,
      status,
      feedback: status === "changes_requested" ? feedback : "",
      isLocked: false,
    });
  }

  const studentItems: ValidatedSponsorshipStudentReviewItem[] = [];
  for (let index = 0; index < studentIds.length; index += 1) {
    const studentId = studentIds[index];
    if (priorLockedStudentIds.has(studentId)) {
      studentItems.push({ studentId, status: "approved", feedback: "", isLocked: true });
      continue;
    }

    const decision = asRecord(studentDecisions[studentId]);
    const rawStatus = decision ? readTrimmedString(decision.status) : "pending";
    const status: ReviewStatus =
      rawStatus === "approved" || rawStatus === "changes_requested" ? rawStatus : "pending";
    const feedback = decision ? readTrimmedString(decision.feedback) : "";

    if (status === "changes_requested" && !feedback) {
      return {
        ok: false,
        error: `Add a written reason for student row ${index + 1} marked as changes requested before saving.`,
      };
    }

    studentItems.push({
      studentId,
      status,
      feedback: status === "changes_requested" ? feedback : "",
      isLocked: false,
    });
  }

  return {
    ok: true,
    data: {
      headerItems,
      studentItems,
      outcome: "in_progress",
    },
  };
}

function parseSingleSponsorshipStudent(
  row: Record<string, unknown>,
  label: string,
  mode: "in_progress" | "submitted",
  options: { todayIso?: string } = {},
): ValidationResult<ValidatedSponsorshipStudent> {
  const firstname = readTrimmedString(row.firstname);
  const surname = readTrimmedString(row.surname);
  const schoolName = readTrimmedString(row.schoolName);
  const rawGrade = row.grade;
  const rawNextGradeDate = readTrimmedString(row.nextGradeDate);
  const isBoarding =
    row.isBoarding === true || row.isBoarding === "true" || row.isBoarding === "yes";

  if (mode === "submitted") {
    if (!firstname) return { ok: false, error: `${label}: First Name is required.` };
    if (!surname) return { ok: false, error: `${label}: Surname is required.` };
    if (!schoolName) return { ok: false, error: `${label}: Name of School is required.` };
  }

  let age: number | null = null;
  if (!isEmptyScalar(row.age)) {
    const parsedAge = parseStrictInteger(row.age);
    if (parsedAge === null || parsedAge <= 0 || parsedAge >= 116) {
      return { ok: false, error: `${label}: Age must be a whole number between 1 and 115.` };
    }
    age = parsedAge;
  } else if (mode === "submitted") {
    return { ok: false, error: `${label}: Age is required.` };
  }

  let grade = "";
  if (!isEmptyScalar(rawGrade)) {
    const parsedGrade = parseStrictInteger(rawGrade);
    if (parsedGrade === null || parsedGrade < 0) {
      return { ok: false, error: `${label}: Grade must be a non-negative whole number.` };
    }
    grade = String(parsedGrade);
  } else if (mode === "submitted") {
    return { ok: false, error: `${label}: Grade is required.` };
  }

  let nextGradeDate: string | null = null;
  if (rawNextGradeDate) {
    if (!isValidIsoDate(rawNextGradeDate)) {
      return { ok: false, error: `${label}: Enter a valid "Going to next grade" date.` };
    }
    if (mode === "submitted" && !isFutureIsoDate(rawNextGradeDate, options.todayIso)) {
      return { ok: false, error: `${label}: "Going to next grade" must be a future date.` };
    }
    nextGradeDate = rawNextGradeDate;
  } else if (mode === "submitted") {
    return { ok: false, error: `${label}: "Going to next grade" date is required.` };
  }

  let siblingsTotal: number | null = null;
  if (!isEmptyScalar(row.siblingsTotal)) {
    const parsed = parseStrictInteger(row.siblingsTotal);
    if (parsed === null || parsed < 0) {
      return {
        ok: false,
        error: `${label}: Siblings in Total must be a non-negative whole number.`,
      };
    }
    siblingsTotal = parsed;
  } else if (mode === "submitted") {
    return { ok: false, error: `${label}: Siblings in Total is required.` };
  }

  let siblingsAtCanaan: number | null = null;
  if (!isEmptyScalar(row.siblingsAtCanaan)) {
    const parsed = parseStrictInteger(row.siblingsAtCanaan);
    if (parsed === null || parsed < 0) {
      return {
        ok: false,
        error: `${label}: Siblings at Canaan must be a non-negative whole number.`,
      };
    }
    siblingsAtCanaan = parsed;
  } else if (mode === "submitted") {
    return { ok: false, error: `${label}: Siblings at Canaan is required.` };
  }

  const costs = {} as Record<SponsorshipCostKey, string>;
  for (const costKey of SPONSORSHIP_COST_KEYS) {
    const rawCost = row[costKey];
    if (isEmptyScalar(rawCost)) {
      costs[costKey] = "0.00";
      continue;
    }
    const parsedCost = parseNonNegativeDecimalResult(rawCost);
    if (!parsedCost.ok) {
      return {
        ok: false,
        error: `${label}: "${SPONSORSHIP_COST_LABELS[costKey]}" ${parsedCost.reason}`,
      };
    }
    costs[costKey] = parsedCost.value;
  }

  return {
    ok: true,
    data: {
      firstname,
      surname,
      schoolName,
      age,
      grade,
      nextGradeDate,
      siblingsTotal,
      siblingsAtCanaan,
      isBoarding,
      ...costs,
    },
  };
}

export function validateSponsorshipRevision(
  input: unknown,
  allowedHeaderKeys: ReadonlySet<SponsorshipHeaderFieldKey>,
  allowedStudentIds: ReadonlySet<string>,
  mode: "in_progress" | "submitted",
  options: { todayIso?: string } = {},
): ValidationResult<ValidatedSponsorshipRevisionData> {
  if (allowedHeaderKeys.size === 0 && allowedStudentIds.size === 0) {
    return { ok: false, error: "No fields or student rows are open for revision." };
  }

  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid revision payload." };

  const result: ValidatedSponsorshipRevisionData = {
    updatedStudents: [],
    deletedStudentIds: [],
  };

  if (allowedHeaderKeys.has("title")) {
    const title = readTrimmedString(body.title);
    if (!title && mode === "submitted") {
      return { ok: false, error: "Project Name cannot be empty." };
    }
    if (title || Object.prototype.hasOwnProperty.call(body, "title")) {
      if (title) result.title = title;
    }
  }

  if (allowedHeaderKeys.has("location") && Object.prototype.hasOwnProperty.call(body, "location")) {
    result.location = readTrimmedString(body.location);
  }

  if (allowedHeaderKeys.has("projectDurationMonths")) {
    const rawDuration = body.projectDurationMonths;
    if (isEmptyScalar(rawDuration)) {
      if (mode === "submitted") {
        return { ok: false, error: "Project Duration must be a whole number of at least 1 month." };
      }
    } else {
      const parsedDuration = parseStrictInteger(rawDuration);
      if (parsedDuration === null || parsedDuration < 1) {
        return { ok: false, error: "Project Duration must be a whole number of at least 1 month." };
      }
      result.projectDurationMonths = parsedDuration;
    }
  }

  for (const fieldKey of NARRATIVE_FIELD_KEYS) {
    if (!allowedHeaderKeys.has(fieldKey)) continue;
    const value = readTrimmedString(body[fieldKey]);
    if (!value && mode === "submitted") {
      return { ok: false, error: `${NARRATIVE_FIELD_LABELS[fieldKey]} cannot be empty.` };
    }
    if (value || Object.prototype.hasOwnProperty.call(body, fieldKey)) {
      result[fieldKey] = value;
    }
  }

  const deletedSet = new Set<string>();
  if (Array.isArray(body.deletedStudentIds)) {
    for (const rawId of body.deletedStudentIds) {
      const id = readTrimmedString(rawId);
      if (!id) continue;
      if (!allowedStudentIds.has(id)) {
        return { ok: false, error: "Only rejected student rows can be deleted." };
      }
      deletedSet.add(id);
    }
  }
  result.deletedStudentIds = [...deletedSet];

  if (Array.isArray(body.students)) {
    for (let index = 0; index < body.students.length; index += 1) {
      const row = asRecord(body.students[index]);
      if (!row) return { ok: false, error: `Student row ${index + 1} is invalid.` };
      const id = readTrimmedString(row.id);
      if (!id || !allowedStudentIds.has(id)) {
        return { ok: false, error: "Only rejected student rows can be updated." };
      }
      if (deletedSet.has(id)) continue;

      const parsed = parseSingleSponsorshipStudent(row, `Student row ${index + 1}`, mode, options);
      if (!parsed.ok) return parsed;
      result.updatedStudents.push({ id, ...parsed.data });
    }
  }

  return { ok: true, data: result };
}

export function validateReviewDraft(
  input: unknown,
  priorLockedKeys: ReadonlySet<ReviewFieldKey>,
): ValidationResult<{ items: ValidatedReviewDraftItem[]; outcome: "in_progress" }> {
  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid review payload." };

  const decisions = asRecord(body.decisions) ?? {};
  const items: ValidatedReviewDraftItem[] = [];

  for (const fieldKey of REVIEW_FIELD_KEYS) {
    if (priorLockedKeys.has(fieldKey)) {
      items.push({
        fieldKey,
        status: "approved",
        feedback: "",
        isLocked: true,
      });
      continue;
    }

    const decision = asRecord(decisions[fieldKey]);
    const rawStatus = decision ? readTrimmedString(decision.status) : "pending";
    const status: ReviewStatus =
      rawStatus === "approved" || rawStatus === "changes_requested" ? rawStatus : "pending";

    const feedback = decision ? readTrimmedString(decision.feedback) : "";
    if (status === "changes_requested" && !feedback) {
      return {
        ok: false,
        error: `Add a written reason for "${fieldKey}" marked as changes requested before saving.`,
      };
    }

    items.push({
      fieldKey,
      status,
      feedback: status === "changes_requested" ? feedback : "",
      isLocked: false,
    });
  }

  return {
    ok: true,
    data: { items, outcome: "in_progress" },
  };
}

export function validateRevisionDraft(
  input: unknown,
  allowedKeys: ReadonlySet<ReviewFieldKey>,
): ValidationResult<ValidatedRevisionData> {
  if (allowedKeys.size === 0) {
    return { ok: false, error: "No sections are open for revision." };
  }

  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid revision payload." };

  const infrastructureFields: Partial<Record<InfrastructureScalarFieldKey, string>> = {};
  let beneficiaries: ValidatedBeneficiary[] | undefined;
  let costs: ValidatedProjectCost[] | undefined;

  for (const key of REVIEW_FIELD_KEYS) {
    if (!allowedKeys.has(key)) continue;

    if (key === "beneficiaries") {
      const rawPeople = body.beneficiaries ?? body.people;
      if (Array.isArray(rawPeople)) {
        const validRows: ValidatedBeneficiary[] = [];
        for (const entry of rawPeople) {
          const row = asRecord(entry);
          if (!row) continue;
          const firstname = readTrimmedString(row.firstname ?? row.firstName);
          const surname = readTrimmedString(row.surname ?? row.lastName);
          const info = readTrimmedString(row.info ?? row.additionalInfo);
          const familyMembers = parseStrictInteger(row.familyMembers);
          const age = parseStrictInteger(row.age);
          if (
            firstname &&
            surname &&
            familyMembers !== null &&
            familyMembers >= 1 &&
            age !== null &&
            age >= 0 &&
            age <= 117
          ) {
            validRows.push({
              firstname,
              surname,
              additionalInfo: info || null,
              familyMembers,
              age,
            });
          }
        }
        beneficiaries = validRows;
      }
      continue;
    }

    if (key === "costs") {
      if (Array.isArray(body.costs)) {
        const validCosts: ValidatedProjectCost[] = [];
        for (const entry of body.costs) {
          const row = asRecord(entry);
          if (!row) continue;
          const description = readTrimmedString(row.description);
          const amount = parseNonNegativeDecimal(row.amount);
          const category = readTrimmedString(row.category);
          if (description && amount !== null && (category === "NRC" || category === "RC")) {
            validCosts.push({ description, amount, category });
          }
        }
        costs = validCosts;
      }
      continue;
    }

    if (key === "fundsNeededBy") {
      const dateValue = readTrimmedString(body.fundsNeededBy);
      if (dateValue) {
        if (!isValidIsoDate(dateValue)) {
          return { ok: false, error: "Select a valid date for when funds are needed." };
        }
        infrastructureFields.fundsNeededBy = dateValue;
      }
      continue;
    }

    if (key === "additionalInfo") {
      if (Object.prototype.hasOwnProperty.call(body, "additionalInfo")) {
        infrastructureFields.additionalInfo = readTrimmedString(body.additionalInfo);
      }
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(body, key)) {
      infrastructureFields[key] = readTrimmedString(body[key]);
    }
  }

  return {
    ok: true,
    data: {
      infrastructureFields,
      ...(beneficiaries !== undefined ? { beneficiaries } : {}),
      ...(costs !== undefined ? { costs } : {}),
    },
  };
}

export function validateReviewSubmission(
  input: unknown,
  priorLockedKeys: ReadonlySet<ReviewFieldKey>,
): ValidationResult<ValidatedReviewSubmission> {
  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid review payload." };

  const decisions = asRecord(body.decisions);
  if (!decisions) return { ok: false, error: "Review decisions are required." };

  const items: ValidatedReviewItem[] = [];

  for (const fieldKey of REVIEW_FIELD_KEYS) {
    if (priorLockedKeys.has(fieldKey)) {
      items.push({
        fieldKey,
        status: "approved",
        feedback: "",
        isLocked: true,
      });
      continue;
    }

    const decision = asRecord(decisions[fieldKey]);
    if (!decision) {
      return { ok: false, error: `Select Approve or Request changes for "${fieldKey}".` };
    }

    const status = readTrimmedString(decision.status);
    if (status !== "approved" && status !== "changes_requested") {
      return {
        ok: false,
        error: `Decision for "${fieldKey}" must be approved or changes_requested.`,
      };
    }

    const feedback = readTrimmedString(decision.feedback);
    if (status === "changes_requested" && !feedback) {
      return {
        ok: false,
        error: `Provide feedback explaining the requested changes for "${fieldKey}".`,
      };
    }

    items.push({
      fieldKey,
      status,
      feedback: status === "changes_requested" ? feedback : "",
      isLocked: false,
    });
  }

  const outcome = items.some((item) => item.status === "changes_requested")
    ? "needs_revision"
    : "approved";

  return {
    ok: true,
    data: {
      items,
      outcome,
    },
  };
}

export function validateRevisionPayload(
  input: unknown,
  allowedKeys: ReadonlySet<ReviewFieldKey>,
): ValidationResult<ValidatedRevisionData> {
  if (allowedKeys.size === 0) {
    return { ok: false, error: "No sections are open for revision." };
  }

  const body = asRecord(input);
  if (!body) return { ok: false, error: "Invalid revision payload." };

  const infrastructureFields: Partial<Record<InfrastructureScalarFieldKey, string>> = {};
  let beneficiaries: ValidatedBeneficiary[] | undefined;
  let costs: ValidatedProjectCost[] | undefined;

  for (const key of REVIEW_FIELD_KEYS) {
    if (!allowedKeys.has(key)) continue;

    if (key === "beneficiaries") {
      const result = validateBeneficiaries(body.beneficiaries ?? body.people, {
        requireNonEmpty: true,
      });
      if (!result.ok) return result;
      beneficiaries = result.data;
      continue;
    }

    if (key === "costs") {
      const result = validateProjectCosts(body.costs, { requireNonEmpty: true });
      if (!result.ok) return result;
      costs = result.data;
      continue;
    }

    if (key === "fundsNeededBy") {
      const dateValue = readTrimmedString(body.fundsNeededBy);
      if (!isValidIsoDate(dateValue)) {
        return { ok: false, error: "Select a valid date for when funds are needed." };
      }
      infrastructureFields.fundsNeededBy = dateValue;
      continue;
    }

    if (key === "additionalInfo") {
      if (body.additionalInfo !== undefined && typeof body.additionalInfo !== "string") {
        return { ok: false, error: "Additional information must be text." };
      }
      infrastructureFields.additionalInfo = readTrimmedString(body.additionalInfo);
      continue;
    }

    const textValue = readTrimmedString(body[key]);
    if (!textValue) {
      return { ok: false, error: `Enter updated text for "${NARRATIVE_FIELD_LABELS[key]}".` };
    }
    infrastructureFields[key] = textValue;
  }

  return {
    ok: true,
    data: {
      infrastructureFields,
      ...(beneficiaries !== undefined ? { beneficiaries } : {}),
      ...(costs !== undefined ? { costs } : {}),
    },
  };
}
