import "server-only";

import { pool } from "@/lib/db";
import type { ProjectStatus, ProjectType } from "@/lib/project-validation";
import type { AdminProgram, AdminProgramProject, ProgramManager } from "../types";
import { listUsers } from "../users/data";

/** Lists all programs with their managers (longest-standing first) and projects (newest first). */
export async function listPrograms(): Promise<AdminProgram[]> {
  // Checks that the caller is an admin.
  const usersById = new Map((await listUsers()).map((user) => [user.id, user]));

  const client = await pool.connect();
  try {
    const [programsResult, projectsResult] = await Promise.all([
      client.query<{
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
      ),
      client.query<{
        id: string;
        program_id: string;
        title: string;
        status: ProjectStatus;
        project_type: ProjectType;
        created_at: Date | string;
        created_by_name: string | null;
        created_by_email: string | null;
      }>(
        `select
           pr.id,
           pr.program_id,
           pr.title,
           pr.status,
           pr.project_type,
           pr.created_at,
           u.name as created_by_name,
           u.email as created_by_email
         from public.projects pr
         left join public."user" u on u.id = pr.created_by
         order by pr.created_at desc`,
      ),
    ]);

    const projectsByProgramId = new Map<string, AdminProgramProject[]>();
    for (const row of projectsResult.rows) {
      const list = projectsByProgramId.get(row.program_id) ?? [];
      list.push({
        id: row.id,
        programId: row.program_id,
        title: row.title,
        status: row.status,
        projectType: row.project_type,
        createdAt: new Date(row.created_at).toISOString(),
        createdByName: row.created_by_name?.trim() || "Unknown user",
        createdByEmail: row.created_by_email ?? "",
      });
      projectsByProgramId.set(row.program_id, list);
    }

    return programsResult.rows.map((row) => ({
      id: row.id,
      name: row.name,
      hasProjects: row.has_projects,
      managers: row.manager_ids.flatMap((id) => usersById.get(id) ?? []),
      projects: projectsByProgramId.get(row.id) ?? [],
    }));
  } finally {
    client.release();
  }
}

/** Lists the users who can be assigned as a program manager. */
export async function listAvailableManagers(): Promise<ProgramManager[]> {
  return (await listUsers()).filter(
    (user) => user.status !== "removed" && user.roles.includes("program_manager"),
  );
}
