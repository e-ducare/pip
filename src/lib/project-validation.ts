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
export type ProjectStatus = "submitted" | "needs_revision" | "approved";
export type ReviewStatus = "pending" | "approved" | "changes_requested";
export type ReviewOutcome = "in_progress" | "needs_revision" | "approved";
export type CostCategory = "NRC" | "RC";

export type ValidatedBeneficiary = {
  name: string;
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

export type InfrastructureScalarFieldKey =
  | NarrativeFieldKey
  | "fundsNeededBy"
  | "additionalInfo";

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
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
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

function parseNonNegativeDecimal(value: unknown): string | null {
  let raw: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0 || value > MAX_COST_AMOUNT) return null;
    raw = value.toFixed(2);
  } else if (typeof value === "string") {
    raw = value.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_COST_AMOUNT) return null;
    raw = parsed.toFixed(2);
  } else {
    return null;
  }
  return raw;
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

    const name = readTrimmedString(row.name);
    const info = readTrimmedString(row.info ?? row.additionalInfo);
    const familyRaw = row.familyMembers;
    const ageRaw = row.age;

    const isBlankRow =
      !name && !info && isEmptyScalar(familyRaw) && isEmptyScalar(ageRaw);

    if (isBlankRow) continue;

    if (!name) {
      return { ok: false, error: `Beneficiary row ${index + 1} is missing a name.` };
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
      name,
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

    const amount = parseNonNegativeDecimal(amountRaw);
    if (amount === null) {
      return {
        ok: false,
        error: `Cost row ${index + 1} must have a valid non-negative amount.`,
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
      amount,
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
      ...narrativeValues,
      fundsNeededBy,
      additionalInfo,
      beneficiaries: beneficiariesResult.data,
      costs: costsResult.data,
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
