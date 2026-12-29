import "server-only";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import type { AdminProgram, ProgramManager } from "../types";

async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    throw new Error("Unauthorized");
  }
}

/** Lists all programs from Postgres with their assigned manager and project presence. */
export async function listPrograms(): Promise<AdminProgram[]> {
  await requireSession();

  const client = await pool.connect();
  try {
    const { rows } = await client.query<{
      id: string;
      name: string;
      manager_id: string;
      manager_name: string;
      manager_email: string;
      has_projects: boolean;
    }>(
      `select
         p.id,
         p.name,
         u.id as manager_id,
         u.name as manager_name,
         u.email as manager_email,
         exists (
           select 1 from public.projects pr where pr.program_id = p.id
         ) as has_projects
       from public.programs p
       join public."user" u on u.id = p.manager_id
       order by p.name asc`,
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      hasProjects: row.has_projects,
      managers: [
        {
          id: row.manager_id,
          name: row.manager_name,
          email: row.manager_email,
          status: "active",
        },
      ],
    }));
  } finally {
    client.release();
  }
}

/** Lists all user accounts in public."user" available to assign as a program manager. */
export async function listAvailableManagers(): Promise<ProgramManager[]> {
  await requireSession();

  const client = await pool.connect();
  try {
    const { rows } = await client.query<{
      id: string;
      name: string;
      email: string;
    }>(
      `select id, name, email
       from public."user"
       order by lower(email) asc`,
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      status: "active",
    }));
  } finally {
    client.release();
  }
}
