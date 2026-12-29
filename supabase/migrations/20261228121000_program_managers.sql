-- A program can have several managers. Replaces programs.manager_id.

begin;

create table public.program_managers (
  program_id uuid not null references public.programs (id) on delete cascade,
  user_id text not null references public."user" ("id") on delete cascade,
  created_at timestamptz not null default now(),
  primary key (program_id, user_id)
);

create index program_managers_user_id_idx on public.program_managers (user_id);

insert into public.program_managers (program_id, user_id, created_at)
select id, manager_id, created_at from public.programs;

alter table public.programs drop column manager_id;

alter table public.program_managers enable row level security;

revoke all on table public.program_managers
from public, anon, authenticated, service_role;

commit;
