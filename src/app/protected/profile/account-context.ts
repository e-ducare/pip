import type { Role } from "@/lib/roles";

export type AccountRoleId = Role;

export type AccountContext = {
  roles: AccountRoleId[];
  programs: string[];
};
