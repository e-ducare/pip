import Link from "next/link";
import { headers } from "next/headers";
import { ProfileNavigation } from "@/components/profile-navigation";
import { auth } from "@/lib/auth";
import { isAdminUser } from "@/lib/roles";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });

  return (
    <main className="min-h-screen flex flex-col items-center">
      <div className="flex-1 w-full flex flex-col items-center">
        <nav className="w-full flex justify-center border-b border-b-foreground/10 h-16">
          <div className="w-full max-w-6xl flex justify-between items-center p-3 px-5 text-sm">
            <div className="flex gap-5 items-center font-semibold">
              <Link href={"/"}>Home</Link>
              {session && isAdminUser(session.user) && <Link href={"/protected/admin"}>Admin</Link>}
            </div>
            <ProfileNavigation />
          </div>
        </nav>
        <div className="flex-1 w-full flex flex-col gap-20 max-w-6xl p-5">{children}</div>
      </div>
    </main>
  );
}
