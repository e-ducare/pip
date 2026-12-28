import { listAvailableManagers, listPrograms } from "./data";
import ProgramsClient from "./programs-client";

export default async function AdminProgramsPage() {
  const [programs, availableManagers] = await Promise.all([
    listPrograms(),
    listAvailableManagers(),
  ]);

  return <ProgramsClient initialPrograms={programs} availableManagers={availableManagers} />;
}
