import type { ProjectCurrency } from "@/lib/project-validation";
import type { SponsorshipStudentRecord } from "@/lib/projects";

export type SponsorshipHeaderMeta = {
  title: string;
  reference: string;
  applicant: string;
  location: string;
  programName: string;
  submittedOn: string;
  currentRound: number;
  currency: ProjectCurrency;
  projectDurationMonths: number | null;
  situation: string;
  risk: string;
  goal: string;
  mission: string;
  change: string;
  sustainability: string;
};

export const sampleSponsorshipMeta: SponsorshipHeaderMeta = {
  title: "Annual Sponsorship Request 2026",
  reference: "SPR-2026-DEMO",
  applicant: "Sample Applicant",
  location: "Sample Region, Tanzania",
  programName: "Sample Program",
  submittedOn: "20 December 2026",
  currentRound: 1,
  currency: "TZS",
  projectDurationMonths: 12,
  situation: "Several students need annual tuition and boarding support to remain in school.",
  risk: "Without continued funding, enrolled students face dropping out mid-year.",
  goal: "Cover full academic year costs for all listed students.",
  mission: "Directly supports vulnerable children's education and basic well-being.",
  change: "Students remain continuously enrolled and advance to their next grade on schedule.",
  sustainability: "Annual partner budgeting and school attendance verification ensure compliance.",
};

export const sampleSponsorshipStudents: SponsorshipStudentRecord[] = [
  {
    id: "demo-student-1",
    firstname: "Student",
    surname: "One",
    schoolName: "Primary School A",
    age: "12",
    grade: "6",
    nextGradeDate: "2028-01-15",
    siblingsTotal: "3",
    siblingsAtCanaan: "1",
    isBoarding: false,
    costSchoolFee: "150000.00",
    costUniformClothes: "30000.00",
    costGirlsNeeds: "15000.00",
    costHealthInsurance: "20000.00",
    costStationaryBooks: "25000.00",
    costTransportation: "0.00",
    costPocketMoney: "0.00",
    costNationalExams: "10000.00",
    costFood: "0.00",
    costCare: "0.00",
    costOther: "0.00",
    totalLocal: "250000.00",
    totalUsd: "0.00",
    monthlyUsd: null,
    totalEur: "0.00",
    monthlyEur: null,
  },
  {
    id: "demo-student-2",
    firstname: "Student",
    surname: "Two",
    schoolName: "Secondary School B",
    age: "15",
    grade: "8",
    nextGradeDate: "2028-01-15",
    siblingsTotal: "2",
    siblingsAtCanaan: "0",
    isBoarding: true,
    costSchoolFee: "240000.00",
    costUniformClothes: "35000.00",
    costGirlsNeeds: "0.00",
    costHealthInsurance: "20000.00",
    costStationaryBooks: "30000.00",
    costTransportation: "15000.00",
    costPocketMoney: "10000.00",
    costNationalExams: "30000.00",
    costFood: "20000.00",
    costCare: "0.00",
    costOther: "0.00",
    totalLocal: "400000.00",
    totalUsd: "0.00",
    monthlyUsd: null,
    totalEur: "0.00",
    monthlyEur: null,
  },
  {
    id: "demo-student-3",
    firstname: "Student",
    surname: "Three",
    schoolName: "College C",
    age: "19",
    grade: "12",
    nextGradeDate: "2028-09-01",
    siblingsTotal: "4",
    siblingsAtCanaan: "1",
    isBoarding: true,
    costSchoolFee: "300000.00",
    costUniformClothes: "25000.00",
    costGirlsNeeds: "15000.00",
    costHealthInsurance: "25000.00",
    costStationaryBooks: "40000.00",
    costTransportation: "20000.00",
    costPocketMoney: "15000.00",
    costNationalExams: "20000.00",
    costFood: "0.00",
    costCare: "0.00",
    costOther: "0.00",
    totalLocal: "460000.00",
    totalUsd: "0.00",
    monthlyUsd: null,
    totalEur: "0.00",
    monthlyEur: null,
  },
];

export const sampleHeaderFeedback = {
  projectDurationMonths:
    "Confirm whether the sponsorship covers 12 full months or 10 school months.",
};

export const sampleStudentFeedback: Record<string, string> = {
  "demo-student-2":
    "School fee appears high relative to other boarding students. Please verify and update or remove this row.",
};
