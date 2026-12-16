-- Dataroom review state, versioned files, missing-file requests, and audit trail.
-- Access is through the Next.js server, which authorizes each request with the Better Auth session.

begin;

create table public.project_datarooms (
  project_id uuid primary key references public.projects (id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'needs_revision', 'approved')),
  current_round integer not null default 1 check (current_round >= 1),
  drive_project_folder_id text,
  drive_docs_folder_id text,
  drive_round_folders jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  submitted_by text references public."user" ("id"),
  reviewed_at timestamptz,
  reviewed_by text references public."user" ("id"),
  reviewer_general_note text,
  applicant_additional_files_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.dataroom_file_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.project_datarooms (project_id) on delete cascade,
  round integer not null check (round >= 1),
  title text not null check (length(btrim(title)) > 0),
  reason text not null check (length(btrim(reason)) > 0),
  status text not null default 'open' check (status in ('open', 'fulfilled')),
  created_by text references public."user" ("id"),
  created_at timestamptz not null default now()
);

create table public.dataroom_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.project_datarooms (project_id) on delete cascade,
  round integer not null check (round >= 1),
  drive_file_id text not null,
  drive_folder_id text not null,
  drive_web_view_link text,
  file_name text not null check (length(btrim(file_name)) > 0),
  mime_type text not null,
  file_size bigint not null check (file_size > 0),
  replaces_file_id uuid references public.dataroom_files (id) on delete set null,
  fulfills_request_id uuid references public.dataroom_file_requests (id) on delete set null,
  superseded_by uuid references public.dataroom_files (id) on delete set null,
  uploaded_by text references public."user" ("id"),
  uploaded_at timestamptz not null default now(),
  review_status text not null default 'pending'
    check (review_status in ('pending', 'approved', 'rejected')),
  review_note text,
  replacement_required boolean not null default true,
  locked_approved boolean not null default false,
  reviewed_by text references public."user" ("id"),
  reviewed_at timestamptz,
  unique (project_id, drive_file_id),
  check (review_status <> 'rejected' or length(btrim(coalesce(review_note, ''))) > 0),
  check (not locked_approved or review_status = 'approved')
);

create table public.dataroom_audit_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.project_datarooms (project_id) on delete cascade,
  round integer not null check (round >= 1),
  event_type text not null,
  actor_id text references public."user" ("id"),
  summary text not null,
  detail text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Explicit indexes for foreign keys and lookups
create index dataroom_files_project_round_idx on public.dataroom_files (project_id, round);
create index dataroom_files_replaces_idx on public.dataroom_files (replaces_file_id);
create index dataroom_files_fulfills_idx on public.dataroom_files (fulfills_request_id);
create index dataroom_files_superseded_by_idx on public.dataroom_files (superseded_by);
create index dataroom_file_requests_project_status_idx on public.dataroom_file_requests (project_id, status);
create index dataroom_audit_events_project_created_idx on public.dataroom_audit_events (project_id, created_at desc);

-- Automatic updated_at trigger (reuses function from 20261210104500_projects_and_reviews.sql)
create trigger project_datarooms_set_updated_at
  before update on public.project_datarooms
  for each row execute function public.set_updated_at();

-- Row Level Security enabled with zero browser-facing policies
alter table public.project_datarooms enable row level security;
alter table public.dataroom_file_requests enable row level security;
alter table public.dataroom_files enable row level security;
alter table public.dataroom_audit_events enable row level security;

revoke all on table
  public.project_datarooms,
  public.dataroom_file_requests,
  public.dataroom_files,
  public.dataroom_audit_events
from public, anon, authenticated, service_role;

commit;
