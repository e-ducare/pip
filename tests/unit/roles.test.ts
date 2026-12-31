import { describe, expect, it } from "vitest";
import {
  canExportFxTotals,
  hasDataroomReviewerRole,
  isAdminUser,
  isProgramManagerUser,
  parseRoles,
} from "@/lib/roles";

describe("roles helpers", () => {
  it("parses single, multiple, padded, unknown, and empty roles", () => {
    expect(parseRoles(null)).toEqual([]);
    expect(parseRoles(undefined)).toEqual([]);
    expect(parseRoles("")).toEqual([]);
    expect(parseRoles("program_manager")).toEqual(["program_manager"]);
    expect(parseRoles(" board , program_manager , unknown ")).toEqual([
      "board",
      "program_manager",
    ]);
    expect(parseRoles("program_manager,admin,board")).toEqual([
      "admin",
      "board",
      "program_manager",
    ]);
  });

  it("identifies admins only when admin role is present", () => {
    expect(isAdminUser({ role: "admin" })).toBe(true);
    expect(isAdminUser({ role: "admin,program_manager" })).toBe(true);
    expect(isAdminUser({ role: "program_manager" })).toBe(false);
    expect(isAdminUser({ role: "board" })).toBe(false);
    expect(isAdminUser({ role: null })).toBe(false);
  });

  it("identifies program managers only when program_manager role is present", () => {
    expect(isProgramManagerUser({ role: "program_manager" })).toBe(true);
    expect(isProgramManagerUser({ role: "board, program_manager" })).toBe(true);
    expect(isProgramManagerUser({ role: "admin" })).toBe(false);
    expect(isProgramManagerUser({ role: "board" })).toBe(false);
    expect(isProgramManagerUser({ role: null })).toBe(false);
  });

  it("grants dataroom reviewer role only to admin and board, never program_manager alone", () => {
    expect(hasDataroomReviewerRole({ role: "admin" })).toBe(true);
    expect(hasDataroomReviewerRole({ role: "board" })).toBe(true);
    expect(hasDataroomReviewerRole({ role: "board,program_manager" })).toBe(true);
    expect(hasDataroomReviewerRole({ role: "admin,program_manager" })).toBe(true);
    expect(hasDataroomReviewerRole({ role: "program_manager" })).toBe(false);
    expect(hasDataroomReviewerRole({ role: "unknown" })).toBe(false);
    expect(hasDataroomReviewerRole({ role: null })).toBe(false);
  });

  it("allows FX totals export only for admin and board roles, never program_manager alone", () => {
    expect(canExportFxTotals({ role: "admin" })).toBe(true);
    expect(canExportFxTotals({ role: "board" })).toBe(true);
    expect(canExportFxTotals({ role: "admin,program_manager" })).toBe(true);
    expect(canExportFxTotals({ role: "board,program_manager" })).toBe(true);
    expect(canExportFxTotals({ role: "program_manager" })).toBe(false);
    expect(canExportFxTotals({ role: "unknown" })).toBe(false);
    expect(canExportFxTotals({ role: null })).toBe(false);
  });
});
