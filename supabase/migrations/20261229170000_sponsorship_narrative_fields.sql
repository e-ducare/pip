-- Add the 6 narrative overview fields from Infrastructure requests to Sponsorship requests
-- and allow reviewing those fields in public.sponsorship_review_items.

begin;

-- 1. Add narrative columns to public.sponsorship_requests (default '' so Save & Exit drafts
--    and existing rows remain valid; completeness is enforced in API validation on submit).
alter table public.sponsorship_requests
  add column if not exists situation text not null default '',
  add column if not exists risk text not null default '',
  add column if not exists goal text not null default '',
  add column if not exists mission_adherence text not null default '',
  add column if not exists change text not null default '',
  add column if not exists sustainability text not null default '';

-- 2. Extend public.sponsorship_review_items.field_key check constraint to cover narrative fields.
alter table public.sponsorship_review_items
  drop constraint if exists sponsorship_review_items_field_key_check;

alter table public.sponsorship_review_items
  add constraint sponsorship_review_items_field_key_check
  check (
    field_key is null or field_key in (
      'title',
      'location',
      'projectDurationMonths',
      'situation',
      'risk',
      'goal',
      'mission',
      'change',
      'sustainability'
    )
  );

commit;
