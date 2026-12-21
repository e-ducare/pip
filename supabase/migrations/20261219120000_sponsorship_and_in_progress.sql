-- Sponsorship form tables, exchange rate cache, in_progress status, and submitted_at timestamp.
-- Access is through the server using the Better Auth session (RLS enabled with zero public policies).

begin;

-- 1. Extend public.projects.status with 'in_progress' and track submitted_at separately from created_at
alter table public.projects
  drop constraint if exists projects_status_check;

alter table public.projects
  add constraint projects_status_check
  check (status in ('in_progress', 'submitted', 'needs_revision', 'approved'));

alter table public.projects
  add column if not exists submitted_at timestamptz;

-- Backfill submitted_at for existing already-submitted projects
update public.projects
set submitted_at = created_at
where submitted_at is null and status <> 'in_progress';

-- 2. Relax infrastructure_requests constraints so Save & Exit works on partial Infrastructure forms
--    (Completeness is enforced in API validation when transitioning to 'submitted'.)
alter table public.infrastructure_requests
  drop constraint if exists infrastructure_requests_situation_check,
  drop constraint if exists infrastructure_requests_risk_check,
  drop constraint if exists infrastructure_requests_goal_check,
  drop constraint if exists infrastructure_requests_mission_adherence_check,
  drop constraint if exists infrastructure_requests_change_check,
  drop constraint if exists infrastructure_requests_sustainability_check,
  alter column funds_needed_by drop not null;

-- 3. Cache for live FX rates so Save & Exit works reliably and reduces external API calls
create table if not exists public.exchange_rates (
  currency text primary key check (currency in ('VND', 'TZS', 'USD', 'EUR')),
  rate_to_usd numeric(14, 8) not null check (rate_to_usd > 0),
  rate_to_eur numeric(14, 8) not null check (rate_to_eur > 0),
  fetched_at timestamptz not null default now()
);

-- 4. Sponsorship request header, duration, FX snapshot & project-level aggregates
create table if not exists public.sponsorship_requests (
  project_id uuid not null primary key references public.projects (id) on delete cascade,
  project_duration_months integer check (project_duration_months is null or project_duration_months >= 1),
  fx_rate_to_usd numeric(14, 8) check (fx_rate_to_usd is null or fx_rate_to_usd > 0),
  fx_rate_to_eur numeric(14, 8) check (fx_rate_to_eur is null or fx_rate_to_eur > 0),
  fx_rate_locked_at timestamptz,
  total_local numeric(14, 2) not null default 0 check (total_local >= 0),
  total_usd numeric(14, 2) not null default 0 check (total_usd >= 0),
  monthly_usd numeric(14, 2) check (monthly_usd is null or monthly_usd >= 0),
  total_eur numeric(14, 2) not null default 0 check (total_eur >= 0),
  monthly_eur numeric(14, 2) check (monthly_eur is null or monthly_eur >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Sponsored students & itemized costs
create table if not exists public.sponsorship_students (
  id uuid not null default gen_random_uuid() primary key,
  project_id uuid not null references public.projects (id) on delete cascade,

  -- Identity & school details
  firstname text not null default '',
  surname text not null default '',
  school_name text not null default '',
  age integer check (age is null or (age > 0 and age < 116)),
  grade text not null default '',
  next_grade_date date,
  siblings_total integer check (siblings_total is null or siblings_total >= 0),
  siblings_at_canaan integer check (siblings_at_canaan is null or siblings_at_canaan >= 0),

  -- Boarding toggle + singular school fee + remaining cost breakdown
  is_boarding boolean not null default false,
  cost_school_fee numeric(12, 2) not null default 0 check (cost_school_fee >= 0),
  cost_uniform_clothes numeric(12, 2) not null default 0 check (cost_uniform_clothes >= 0),
  cost_girls_needs numeric(12, 2) not null default 0 check (cost_girls_needs >= 0),
  cost_health_insurance numeric(12, 2) not null default 0 check (cost_health_insurance >= 0),
  cost_stationary_books numeric(12, 2) not null default 0 check (cost_stationary_books >= 0),
  cost_transportation numeric(12, 2) not null default 0 check (cost_transportation >= 0),
  cost_pocket_money numeric(12, 2) not null default 0 check (cost_pocket_money >= 0),
  cost_national_exams numeric(12, 2) not null default 0 check (cost_national_exams >= 0),
  cost_food numeric(12, 2) not null default 0 check (cost_food >= 0),
  cost_care numeric(12, 2) not null default 0 check (cost_care >= 0),
  cost_other numeric(12, 2) not null default 0 check (cost_other >= 0),

  -- Backend-calculated totals (total_local shown on UI; USD/EUR hidden on applicant UI)
  total_local numeric(14, 2) not null default 0 check (total_local >= 0),
  total_usd numeric(14, 2) not null default 0 check (total_usd >= 0),
  monthly_usd numeric(14, 2) check (monthly_usd is null or monthly_usd >= 0),
  total_eur numeric(14, 2) not null default 0 check (total_eur >= 0),
  monthly_eur numeric(14, 2) check (monthly_eur is null or monthly_eur >= 0),

  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists sponsorship_students_project_id_idx
  on public.sponsorship_students (project_id);

create index if not exists projects_created_by_status_idx
  on public.projects (created_by, status);

-- Updated-at triggers
drop trigger if exists sponsorship_requests_set_updated_at on public.sponsorship_requests;
create trigger sponsorship_requests_set_updated_at
  before update on public.sponsorship_requests
  for each row execute function public.set_updated_at();

drop trigger if exists sponsorship_students_set_updated_at on public.sponsorship_students;
create trigger sponsorship_students_set_updated_at
  before update on public.sponsorship_students
  for each row execute function public.set_updated_at();

-- Row Level Security enabled with zero browser-facing policies
alter table public.exchange_rates enable row level security;
alter table public.sponsorship_requests enable row level security;
alter table public.sponsorship_students enable row level security;

revoke all on table
  public.exchange_rates,
  public.sponsorship_requests,
  public.sponsorship_students
from public, anon, authenticated, service_role;

commit;
