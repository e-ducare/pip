import "server-only";

import { pool } from "@/lib/db";
import type { AdminProgram, ProgramManager } from "../types";
import { listUsers } from "../users/data";

/** Lists all programs with their managers, longest-standing manager first. */
export async function listPrograms(): Promise<AdminProgram[]> {
  // Checks that the caller is an admin.
  const usersById = new Map((await listUsers()).map((user) => [user.id, user]));

  const client = await pool.connect();
  try {
    const { rows } = await client.query<{
      id: string;
      name: string;
      manager_ids: string[];
      has_projects: boolean;
    }>(
      `select
         p.id,
         p.name,
         array(
           select pm.user_id from public.program_managers pm
           where pm.program_id = p.id
           order by pm.created_at, pm.user_id
         ) as manager_ids,
         exists (
           select 1 from public.projects pr where pr.program_id = p.id
         ) as has_projects
       from public.programs p
       order by p.name asc`,
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      hasProjects: row.has_projects,
      managers: row.manager_ids.flatMap((id) => usersById.get(id) ?? []),
    }));
  } finally {
    client.release();
  }
}

/** Lists the users who can be assigned as a program manager. */
export async function listAvailableManagers(): Promise<ProgramManager[]> {
  return (await listUsers()).filter((user) => user.status !== "removed");
}
