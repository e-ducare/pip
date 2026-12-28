import "server-only";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { isAdminUser } from "@/lib/roles";

/** The signed-in user if they are an admin, otherwise null. Server actions check this. */
export async function getAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session && isAdminUser(session.user) ? session.user : null;
}

/** Pages call this themselves: a layout does not run again on every navigation. */
export async function requireAdmin() {
  return (await getAdmin()) ?? notFound();
}
