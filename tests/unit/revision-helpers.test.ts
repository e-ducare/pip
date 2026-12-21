import { describe, expect, it } from "vitest";
import {
  areBeneficiariesEdited,
  areCostsEdited,
  isTextEdited,
} from "@/app/protected/projects/[id]/_shared/revision-helpers";
import type {
  Beneficiary,
  ProjectCost,
} from "@/app/protected/projects/[id]/feedback-infrastructure-reviewer/feedback-data";

describe("isTextEdited", () => {
  it("ignores whitespace-only changes and empty required text", () => {
    expect(isTextEdited("Original text", "Original text")).toBe(false);
    expect(isTextEdited("  Original text  ", "Original text")).toBe(false);
    expect(isTextEdited("   ", "Original text", true)).toBe(false);
  });

  it("detects meaningful text edits", () => {
    expect(isTextEdited("Updated text", "Original text")).toBe(true);
    expect(isTextEdited("", "Original text", false)).toBe(true);
  });
});

describe("areBeneficiariesEdited", () => {
  const initial: Beneficiary[] = [
    {
      id: "row-1",
      firstname: "Student",
      surname: "A",
      info: "Grade 5",
      familyMembers: "4",
      age: "10",
    },
  ];

  it("returns false when unchanged or invalid", () => {
    expect(areBeneficiariesEdited([{ ...initial[0], id: "other-id" }], initial)).toBe(false);
    expect(areBeneficiariesEdited([], initial)).toBe(false);
    expect(areBeneficiariesEdited([{ ...initial[0], firstname: " " }], initial)).toBe(false);
    expect(areBeneficiariesEdited([{ ...initial[0], surname: " " }], initial)).toBe(false);
  });

  it("returns true when a valid field is updated or a valid row is added", () => {
    expect(areBeneficiariesEdited([{ ...initial[0], info: "Grade 6" }], initial)).toBe(true);
    expect(
      areBeneficiariesEdited(
        [
          ...initial,
          {
            id: "row-2",
            firstname: "Student",
            surname: "B",
            info: "",
            familyMembers: "3",
            age: "9",
          },
        ],
        initial,
      ),
    ).toBe(true);
  });
});

describe("areCostsEdited", () => {
  const initial: ProjectCost[] = [
    {
      id: "cost-1",
      description: "Filter unit",
      amount: "1000",
      category: "NRC",
    },
  ];

  it("returns false when unchanged or invalid", () => {
    expect(areCostsEdited([{ ...initial[0], id: "other-id" }], initial)).toBe(false);
    expect(areCostsEdited([], initial)).toBe(false);
    expect(areCostsEdited([{ ...initial[0], amount: "" }], initial)).toBe(false);
  });

  it("returns true when a valid cost item changes", () => {
    expect(areCostsEdited([{ ...initial[0], amount: "1200" }], initial)).toBe(true);
    expect(areCostsEdited([{ ...initial[0], category: "RC" }], initial)).toBe(true);
  });
});
