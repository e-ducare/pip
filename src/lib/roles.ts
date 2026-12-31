export const roles = ["admin", "board", "program_manager"] as const;
export type Role = (typeof roles)[number];

/** Better Auth stores several roles in one comma-separated column. */
export function parseRoles(value: string | null | undefined): Role[] {
  const stored = (value ?? "").split(",").map((role) => role.trim());
  return roles.filter((role) => stored.includes(role));
}

export function isAdminUser(user: { role?: string | null }): boolean {
  return parseRoles(user.role).includes("admin");
}

export function isProgramManagerUser(user: { role?: string | null }): boolean {
  return parseRoles(user.role).includes("program_manager");
}

/** Only admins and board members can act as dataroom reviewers via role. */
export function hasDataroomReviewerRole(user: { role?: string | null }): boolean {
  return parseRoles(user.role).some((role) => role === "admin" || role === "board");
}

/** Only admins and board members may view/export USD, EUR, FX rate, and monthly columns. */
export function canExportFxTotals(user: { role?: string | null }): boolean {
  return parseRoles(user.role).some((role) => role === "admin" || role === "board");
}
