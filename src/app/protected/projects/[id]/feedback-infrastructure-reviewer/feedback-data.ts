export type Beneficiary = {
  id: string;
  firstname: string;
  surname: string;
  info: string;
  familyMembers: string;
  age: string;
};

export type ProjectCost = {
  id: string;
  description: string;
  amount: string;
  category: "NRC" | "RC";
};

export type NarrativeFieldKey =
  | "situation"
  | "risk"
  | "goal"
  | "mission"
  | "change"
  | "sustainability";

export const narrativeFields: {
  key: NarrativeFieldKey;
  label: string;
  value: string;
  rows: number;
}[] = [
  {
    key: "situation",
    label: "The situation",
    rows: 3,
    value:
      "The primary school in Tanzania serves 186 children but has no reliable source of clean drinking water. Students currently carry water from home or use an uncovered hand pump.",
  },
  {
    key: "risk",
    label: "The risk",
    rows: 3,
    value:
      "Without a safe water source, children may continue to miss lessons due to water-related illness. The school has not yet provided recent information about the health impact.",
  },
  {
    key: "goal",
    label: "The goal",
    rows: 3,
    value:
      "Install a reliable water filtration system at the school and make safe drinking water available to students throughout the school day.",
  },
  {
    key: "mission",
    label: "E-ducare's mission adherence",
    rows: 3,
    value:
      "This project supports vulnerable children's education and well-being by improving access to safe drinking water at school.",
  },
  {
    key: "change",
    label: "What are we changing",
    rows: 3,
    value:
      "The project will replace the current uncovered hand pump with a filtered water point and provide basic maintenance training to school staff.",
  },
  {
    key: "sustainability",
    label: "Sustainability / compliance",
    rows: 3,
    value:
      "A school committee will oversee routine cleaning and maintenance. Replacement filters will be purchased from the school's annual maintenance budget.",
  },
];

export const initialBeneficiaries: Beneficiary[] = [
  {
    id: "student-group-01",
    firstname: "Asha",
    surname: "Devi",
    info: "Grade 5 student; lives near the school",
    familyMembers: "5",
    age: "10",
  },
  {
    id: "student-group-02",
    firstname: "Ravi",
    surname: "Kumar",
    info: "Grade 7 student; household uses the school hand pump",
    familyMembers: "4",
    age: "12",
  },
  {
    id: "student-group-03",
    firstname: "Meena",
    surname: "Singh",
    info: "Grade 4 student",
    familyMembers: "6",
    age: "9",
  },
];

export const initialCosts: ProjectCost[] = [
  {
    id: "cost-01",
    description: "Water filtration unit",
    amount: "48500",
    category: "NRC",
  },
  {
    id: "cost-02",
    description: "Installation and plumbing",
    amount: "18500",
    category: "NRC",
  },
  {
    id: "cost-03",
    description: "Replacement filters",
    amount: "7200",
    category: "RC",
  },
];

export type ReviewStatus = "pending" | "approved" | "changes_requested";
export type ReviewDecision = {
  status: ReviewStatus;
  feedback: string;
  locked?: boolean;
};

export const initialDecisions: Record<string, ReviewDecision> = {
  situation: { status: "pending", feedback: "" },
  risk: { status: "pending", feedback: "" },
  goal: { status: "pending", feedback: "" },
  mission: { status: "pending", feedback: "" },
  change: { status: "pending", feedback: "" },
  sustainability: { status: "pending", feedback: "" },
  beneficiaries: { status: "pending", feedback: "" },
  costs: { status: "pending", feedback: "" },
  fundsNeededBy: { status: "pending", feedback: "" },
  additionalInfo: { status: "pending", feedback: "" },
};

export const initialSubmission = {
  projectName: "Safe Water for a Primary School in Tanzania",
  reference: "INF-2026-014",
  applicant: "Tanzania School Committee",
  location: "Tanzania",
  submittedOn: "18 November 2026",
  fundsNeededBy: "2027-02-15",
  additionalInfo:
    "The school can provide a secure indoor location for the filtration unit. A site visit was completed by the local education coordinator.",
};
