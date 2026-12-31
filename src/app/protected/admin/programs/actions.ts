"use server";

import { revalidatePath } from "next/cache";
import { pool } from "@/lib/db";
import { isUuid } from "@/lib/project-validation";
import { isProgramManagerUser } from "@/lib/roles";
import { getAdmin } from "../session";
import type { ManagerInput, Result } from "../types";

const fail = (error: string): Result => ({ ok: false, error });

function revalidateProgramRoutes() {
  revalidatePath("/protected/admin/programs");
  revalidatePath("/protected/projects/new");
}

function getPgCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/**
 * Creates a program, or updates an existing one when id is set.
 *
 * The form edits one manager, the first that listPrograms returns. Saving replaces only that
 * one and keeps any others.
 */
export async function saveProgram(input: {
  id?: string;
  name: string;
  manager: ManagerInput;
}): Promise<Result> {
  if (!(await getAdmin())) {
    return fail("Only admins can manage programs.");
  }

  const name = input.name.trim();
  if (!name) {
    return fail("Enter a program name.");
  }
  if (name.length > 100) {
    return fail("Program name must be 100 characters or fewer.");
  }
  if (input.id !== undefined && !isUuid(input.id)) {
    return fail("Invalid program.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const managerQuery =
      "userId" in input.manager
        ? {
            text: `select id, role from public."user" where id = $1 and banned is not true`,
            values: [input.manager.userId],
          }
        : {
            text: `select id, role from public."user" where lower(email) = lower($1) and banned is not true`,
            values: [input.manager.email.trim()],
          };

    const managerResult = await client.query<{ id: string; role: string | null }>(
      managerQuery.text,
      managerQuery.values,
    );
    const manager = managerResult.rows[0];
    if (!manager) {
      await client.query("ROLLBACK");
      return fail("Selected program manager was not found.");
    }
    if (!isProgramManagerUser(manager)) {
      await client.query("ROLLBACK");
      return fail("Selected user must have the program_manager role.");
    }
    const managerId = manager.id;

    if (input.id) {
      const updated = await client.query<{ id: string }>(
        `update public.programs
         set name = $1, updated_at = now()
         where id = $2
         returning id`,
        [name, input.id],
      );
      if (updated.rowCount === 0) {
        await client.query("ROLLBACK");
        return fail("Program not found.");
      }
      const current = await client.query<{ user_id: string; created_at: Date }>(
        `select user_id, created_at from public.program_managers
         where program_id = $1
         order by created_at, user_id
         limit 1`,
        [input.id],
      );
      const replaced = current.rows[0];
      if (replaced?.user_id !== managerId) {
        await client.query(
          `delete from public.program_managers where program_id = $1 and user_id = $2`,
          [input.id, replaced?.user_id],
        );
        // Taking over created_at keeps the new manager first.
        await client.query(
          `insert into public.program_managers (program_id, user_id, created_at)
           values ($1, $2, coalesce($3, now()))
           on conflict (program_id, user_id) do update set created_at = excluded.created_at`,
          [input.id, managerId, replaced?.created_at],
        );
      }
    } else {
      await client.query(
        `with program as (
           insert into public.programs (name) values ($1) returning id
         )
         insert into public.program_managers (program_id, user_id)
         select id, $2 from program`,
        [name, managerId],
      );
    }
    await client.query("COMMIT");

    revalidateProgramRoutes();
    return { ok: true };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (getPgCode(error) === "23505") {
      return fail("A program with this name already exists.");
    }
    return fail("Unable to save program. Please try again.");
  } finally {
    client.release();
  }
}

/** Deletes a program that has no associated projects. */
export async function deleteProgram(programId: string): Promise<Result> {
  if (!(await getAdmin())) {
    return fail("Only admins can manage programs.");
  }
  if (!isUuid(programId)) {
    return fail("Invalid program.");
  }

  const client = await pool.connect();
  try {
    const deleted = await client.query<{ id: string }>(
      `delete from public.programs where id = $1 returning id`,
      [programId],
    );
    if (deleted.rowCount === 0) {
      return fail("Program not found.");
    }

    revalidateProgramRoutes();
    return { ok: true };
  } catch (error) {
    if (getPgCode(error) === "23503") {
      return fail("Can't delete a program with projects.");
    }
    return fail("Unable to delete program. Please try again.");
  } finally {
    client.release();
  }
}
