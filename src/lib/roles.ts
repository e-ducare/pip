export const roles = ["admin", "board"] as const;
export type Role = (typeof roles)[number];

/** Better Auth stores several roles in one comma-separated column. */
export function parseRoles(value: string | null | undefined): Role[] {
  const stored = (value ?? "").split(",").map((role) => role.trim());
  return roles.filter((role) => stored.includes(role));
}

export function isAdminUser(user: { role?: string | null }): boolean {
  return parseRoles(user.role).includes("admin");
}
