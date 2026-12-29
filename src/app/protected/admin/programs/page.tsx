import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listAvailableManagers, listPrograms } from "./data";
import ProgramsClient from "./programs-client";

export default async function AdminProgramsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/login");
  }

  const [programs, availableManagers] = await Promise.all([
    listPrograms(),
    listAvailableManagers(),
  ]);

  return <ProgramsClient initialPrograms={programs} availableManagers={availableManagers} />;
}
