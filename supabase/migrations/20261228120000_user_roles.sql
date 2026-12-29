-- Columns of the Better Auth 1.7.15 admin plugin. Additive, so code that does not
-- know about roles keeps working against the same database.
alter table public."user"
  add column "role" text,
  add column "banned" boolean default false,
  add column "banReason" text,
  add column "banExpires" timestamptz;

alter table public."session" add column "impersonatedBy" text;
