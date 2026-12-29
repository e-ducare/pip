import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listProgramsForUser } from "@/lib/projects";
import { NewProjectFlow } from "./new-project-flow";

export default async function NewPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/login");
  }

  const programs = await listProgramsForUser(session.user);

  return <NewProjectFlow programs={programs} />;
}
