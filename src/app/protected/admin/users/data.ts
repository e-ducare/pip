import "server-only";

import { pool } from "@/lib/db";
import { parseRoles } from "@/lib/roles";
import type { AdminUser } from "../types";
import { requireAdmin } from "../session";

export async function listUsers(): Promise<AdminUser[]> {
  await requireAdmin();

  const client = await pool.connect();
  try {
    const { rows } = await client.query<{
      id: string;
      name: string;
      email: string;
      role: string | null;
      banned: boolean | null;
      has_password: boolean;
    }>(
      `select u.id, u.name, u.email, u.role, u.banned,
         exists (
           select 1 from public.account a
           where a."userId" = u.id and a.password is not null
         ) as has_password
       from public."user" u
       order by lower(u.name), u.id`,
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      status: row.banned ? "removed" : row.has_password ? "active" : "invite_pending",
      roles: parseRoles(row.role),
    }));
  } finally {
    client.release();
  }
}
