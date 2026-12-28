"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { roles as knownRoles } from "@/lib/roles";
import { getAdmin } from "../session";
import { isEducareEmail, type Result, type Role } from "../types";
import { sendInvite } from "./invite";

const fail = (error: string): Result => ({ ok: false, error });
const notAdmin = fail("Only admins can manage users.");
const emailFailed = "The invite email couldn't be sent. Try resending it.";

const areKnownRoles = (roles: Role[]) =>
  Array.isArray(roles) && roles.every((role) => knownRoles.includes(role));

function done(): Result {
  revalidatePath("/protected/admin/users");
  return { ok: true };
}

async function findUser(column: "id" | "email", value: string) {
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{
      id: string;
      email: string;
      banned: boolean | null;
      has_password: boolean;
    }>(
      `select u.id, u.email, u.banned,
         exists (
           select 1 from public.account a
           where a."userId" = u.id and a.password is not null
         ) as has_password
       from public."user" u
       where u.${column} = $1`,
      [value],
    );
    return rows[0];
  } finally {
    client.release();
  }
}

export async function inviteUser(input: {
  name: string;
  email: string;
  roles: Role[];
}): Promise<Result> {
  if (!(await getAdmin())) return notAdmin;

  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name || name.length > 100) return fail("Enter a name of up to 100 characters.");
  if (!isEducareEmail(email)) return fail("Enter an email address ending in @e-ducare.org.");
  if (!areKnownRoles(input.roles)) return fail("Unknown role.");

  const existing = await findUser("email", email);
  if (existing) {
    return fail(
      existing.banned
        ? "This user was removed. Restore them instead."
        : "A user with this email already exists.",
    );
  }

  const { user } = await auth.api.createUser({
    body: { name, email, role: input.roles },
    headers: await headers(),
  });
  const sent = await sendInvite(user);
  revalidatePath("/protected/admin/users");
  return sent ? { ok: true } : fail(`User added. ${emailFailed}`);
}

export async function setRoles(userId: string, roles: Role[]): Promise<Result> {
  const admin = await getAdmin();
  if (!admin) return notAdmin;
  if (!areKnownRoles(roles)) return fail("Unknown role.");
  if (userId === admin.id && !roles.includes("admin")) {
    return fail("You can't remove your own admin role.");
  }
  if (!(await findUser("id", userId))) return fail("User not found.");

  await auth.api.setRole({ body: { userId, role: roles }, headers: await headers() });
  return done();
}

export async function resendInvite(userId: string): Promise<Result> {
  if (!(await getAdmin())) return notAdmin;
  const user = await findUser("id", userId);
  if (!user) return fail("User not found.");
  if (user.banned) return fail("This user was removed. Restore them first.");
  if (user.has_password) return fail("This user has already set a password.");

  return (await sendInvite(user)) ? { ok: true } : fail(emailFailed);
}

/** Bans the user, which also signs them out. Their projects and reviews stay. */
export async function removeUser(userId: string): Promise<Result> {
  const admin = await getAdmin();
  if (!admin) return notAdmin;
  if (userId === admin.id) return fail("You can't remove yourself.");
  if (!(await findUser("id", userId))) return fail("User not found.");

  await auth.api.banUser({ body: { userId }, headers: await headers() });
  return done();
}

export async function restoreUser(userId: string): Promise<Result> {
  if (!(await getAdmin())) return notAdmin;
  if (!(await findUser("id", userId))) return fail("User not found.");

  await auth.api.unbanUser({ body: { userId }, headers: await headers() });
  return done();
}
