"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { isProgramManagerUser, parseRoles } from "@/lib/roles";
import type { AccountContext } from "./account-context";

export async function getAccountContext(): Promise<AccountContext | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const roles = parseRoles(session.user.role);
  if (!isProgramManagerUser(session.user)) {
    return { roles, programs: [] };
  }

  const client = await pool.connect();
  try {
    const { rows } = await client.query<{ name: string }>(
      `select p.name
       from public.programs p
       join public.program_managers pm on pm.program_id = p.id
       where pm.user_id = $1
       order by p.name asc`,
      [session.user.id],
    );
    return {
      roles,
      programs: rows.map((program) => program.name),
    };
  } finally {
    client.release();
  }
}
