import { requireAdmin } from "../session";
import { listUsers } from "./data";
import AdminUsersClient from "./users-client";

export default async function AdminUsersPage() {
  const admin = await requireAdmin();

  return <AdminUsersClient currentUserId={admin.id} initialUsers={await listUsers()} />;
}
