-- Projects, programs, infrastructure requests, beneficiaries, costs, and review rounds.
-- Access is through the Next.js server, which authorizes each request with the Better Auth session.
-- Legacy dashboard tables (infrastructure_form, "Beneficiaries", projected_costs) are preserved untouched.

begin;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Table 1: Programs (1 manager -> many programs)
create table public.programs (
  id uuid not null default gen_random_uuid() primary key,
  name text not null unique check (length(btrim(name)) > 0),
  manager_id text not null references public."user" ("id"),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Table 2: Projects (shared parent table for infrastructure & sponsorship)
create table public.projects (
  id uuid not null default gen_random_uuid() primary key,
  program_id uuid not null references public.programs (id),
  created_by text not null references public."user" ("id"),
  project_type text not null check (project_type in ('infrastructure', 'sponsorship')),
  title text not null check (length(btrim(title)) > 0),
  reference_code text unique,
  location text not null default '',
  status text not null default 'submitted'
    check (status in ('submitted', 'needs_revision', 'approved')),
  current_round integer not null default 1 check (current_round >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Table 3: Infrastructure requests (1-to-1 detail table for infrastructure projects)
create table public.infrastructure_requests (
  project_id uuid not null primary key references public.projects (id) on delete cascade,
  situation text not null check (length(btrim(situation)) > 0),
  risk text not null check (length(btrim(risk)) > 0),
  goal text not null check (length(btrim(goal)) > 0),
  mission_adherence text not null check (length(btrim(mission_adherence)) > 0),
  change text not null check (length(btrim(change)) > 0),
  sustainability text not null check (length(btrim(sustainability)) > 0),
  funds_needed_by date not null,
  additional_info text not null default ''
);

-- Table 4: Beneficiaries (many rows per project)
create table public.beneficiaries (
  id uuid not null default gen_random_uuid() primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  additional_info text,
  family_members integer not null check (family_members >= 1),
  age integer not null check (age >= 0 and age <= 117),
  sort_order integer not null default 0 check (sort_order >= 0)
);

-- Table 5: Project costs (many rows per project)
create table public.project_costs (
  id uuid not null default gen_random_uuid() primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  description text not null check (length(btrim(description)) > 0),
  amount numeric(12, 2) not null check (amount >= 0),
  category text not null check (category in ('NRC', 'RC')),
  sort_order integer not null default 0 check (sort_order >= 0)
);

-- Table 6: Project reviews (one row per review round on a project)
create table public.project_reviews (
  id uuid not null default gen_random_uuid() primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  round_number integer not null check (round_number >= 1),
  reviewed_by text references public."user" ("id"),
  outcome text not null default 'in_progress'
    check (outcome in ('in_progress', 'needs_revision', 'approved')),
  date_sent timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, round_number)
);

-- Table 7: Project review items (one row per reviewable field/section within a round)
create table public.project_review_items (
  id uuid not null default gen_random_uuid() primary key,
  review_id uuid not null references public.project_reviews (id) on delete cascade,
  field_key text not null check (
    field_key in (
      'situation',
      'risk',
      'goal',
      'mission',
      'change',
      'sustainability',
      'beneficiaries',
      'costs',
      'fundsNeededBy',
      'additionalInfo'
    )
  ),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'changes_requested')),
  feedback text not null default '',
  is_locked boolean not null default false,
  unique (review_id, field_key),
  check (status <> 'changes_requested' or length(btrim(feedback)) > 0),
  check (not is_locked or status = 'approved')
);

-- Explicit indexes for foreign keys and status filtering
create index programs_manager_id_idx on public.programs (manager_id);
create index projects_program_id_idx on public.projects (program_id);
create index projects_created_by_idx on public.projects (created_by);
create index projects_status_idx on public.projects (status);
create index beneficiaries_project_id_idx on public.beneficiaries (project_id);
create index project_costs_project_id_idx on public.project_costs (project_id);
create index project_reviews_project_id_idx on public.project_reviews (project_id);
create index project_reviews_reviewed_by_idx on public.project_reviews (reviewed_by);
create index project_review_items_review_id_idx on public.project_review_items (review_id);

-- Automatic updated_at triggers
create trigger programs_set_updated_at
  before update on public.programs
  for each row execute function public.set_updated_at();

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- Row Level Security enabled with zero browser-facing policies
alter table public.programs enable row level security;
alter table public.projects enable row level security;
alter table public.infrastructure_requests enable row level security;
alter table public.beneficiaries enable row level security;
alter table public.project_costs enable row level security;
alter table public.project_reviews enable row level security;
alter table public.project_review_items enable row level security;

revoke all on table
  public.programs,
  public.projects,
  public.infrastructure_requests,
  public.beneficiaries,
  public.project_costs,
  public.project_reviews,
  public.project_review_items
from public, anon, authenticated, service_role;

commit;
