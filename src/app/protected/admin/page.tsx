import Link from "next/link";
import { ArrowUpRight, GraduationCap, UsersRound } from "lucide-react";

const adminSections = [
  {
    title: "Users",
    description: "Review and manage the people connected to this project.",
    href: "users",
    Icon: UsersRound,
  },
  {
    title: "Programs",
    description: "Browse and manage the programs submitted for review.",
    href: "programs",
    Icon: GraduationCap,
  },
];

export default async function AdminPage() {
  return (
    <section className="flex min-h-[min(72vh,680px)] flex-1 flex-col px-6 pb-7 sm:px-10 sm:pb-9">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center pb-14">
        <div className="mb-10 text-center">
          <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-grass uppercase">
            Administration
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Admin Page</h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-body sm:text-base">
            Choose an area to continue managing this project.
          </p>
        </div>

        <nav aria-label="Admin sections" className="grid gap-4 sm:grid-cols-2 sm:gap-6">
          {adminSections.map(({ title, description, href, Icon }) => (
            <Link
              key={href}
              href={`/protected/admin/${href}`}
              className="group flex min-h-52 flex-col rounded-xl border border-grey-mid bg-gallifrey p-6 text-body shadow-sm transition duration-200 hover:-translate-y-1 hover:border-grass hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-grass"
            >
              <div className="flex items-start justify-between">
                <span className="grid size-12 place-items-center rounded-xl bg-semi-courgette text-grass">
                  <Icon aria-hidden="true" className="size-6" />
                </span>
              </div>
              <div className="mt-auto flex items-end justify-between gap-4 pt-8">
                <div>
                  <h2 className="text-lg font-semibold">{title}</h2>
                  <p className="mt-1 text-sm leading-5 text-body">{description}</p>
                </div>
                <ArrowUpRight
                  aria-hidden="true"
                  className="mb-1 size-5 shrink-0 text-grass transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </div>
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
