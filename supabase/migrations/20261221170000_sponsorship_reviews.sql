-- Rename public.project_review_items to public.infrastructure_review_items for clarity,
-- and create dedicated public.sponsorship_review_items for sponsorship header fields and student rows.

begin;

-- 1. Rename existing infrastructure review items table (preserves FKs, checks, unique constraint & RLS)
alter table if exists public.project_review_items
  rename to infrastructure_review_items;

alter index if exists public.project_review_items_review_id_idx
  rename to infrastructure_review_items_review_id_idx;

-- 2. Create dedicated sponsorship review items table (header fields + per-student rows)
create table if not exists public.sponsorship_review_items (
  id uuid not null default gen_random_uuid() primary key,
  review_id uuid not null references public.project_reviews (id) on delete cascade,
  field_key text check (
    field_key is null or field_key in ('title', 'location', 'projectDurationMonths')
  ),
  student_id uuid references public.sponsorship_students (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'changes_requested')),
  feedback text not null default '',
  is_locked boolean not null default false,
  check ((field_key is not null) <> (student_id is not null)),
  check (status <> 'changes_requested' or length(btrim(feedback)) > 0),
  check (not is_locked or status = 'approved')
);

create unique index if not exists sponsorship_review_items_review_field_key_idx
  on public.sponsorship_review_items (review_id, field_key)
  where field_key is not null;

create unique index if not exists sponsorship_review_items_review_student_id_idx
  on public.sponsorship_review_items (review_id, student_id)
  where student_id is not null;

create index if not exists sponsorship_review_items_review_id_idx
  on public.sponsorship_review_items (review_id);

create index if not exists sponsorship_review_items_student_id_idx
  on public.sponsorship_review_items (student_id);

alter table public.sponsorship_review_items enable row level security;

revoke all on table public.sponsorship_review_items
  from public, anon, authenticated, service_role;

commit;
