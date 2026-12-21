"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { isUuid } from "@/lib/project-validation";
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

/** Creates a program, or updates an existing one when id is set. */
export async function saveProgram(input: {
  id?: string;
  name: string;
  manager: ManagerInput;
}): Promise<Result> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return fail("Please sign in again to manage programs.");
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
    const managerQuery =
      "userId" in input.manager
        ? {
            text: `select id from public."user" where id = $1`,
            values: [input.manager.userId],
          }
        : {
            text: `select id from public."user" where lower(email) = lower($1)`,
            values: [input.manager.email.trim()],
          };

    const managerResult = await client.query<{ id: string }>(
      managerQuery.text,
      managerQuery.values,
    );
    const managerId = managerResult.rows[0]?.id;
    if (!managerId) {
      return fail("Selected program manager was not found.");
    }

    if (input.id) {
      const updated = await client.query<{ id: string }>(
        `update public.programs
         set name = $1, manager_id = $2, updated_at = now()
         where id = $3
         returning id`,
        [name, managerId, input.id],
      );
      if (updated.rowCount === 0) {
        return fail("Program not found.");
      }
    } else {
      await client.query(
        `insert into public.programs (name, manager_id)
         values ($1, $2)`,
        [name, managerId],
      );
    }

    revalidateProgramRoutes();
    return { ok: true };
  } catch (error) {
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
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return fail("Please sign in again to manage programs.");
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
