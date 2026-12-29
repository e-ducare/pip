import { requireAdmin } from "./session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();

  return (
    <div className="relative left-1/2 -ml-[50vw] flex min-h-screen w-screen flex-col bg-grey-light px-5 pb-5 text-body sm:px-8 sm:pb-8">
      {children}
    </div>
  );
}
