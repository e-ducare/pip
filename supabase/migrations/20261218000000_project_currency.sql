-- Add project-level currency for projected costs.
alter table public.projects
  add column currency text not null default 'USD'
  check (currency in ('VND', 'TZS', 'USD', 'EUR'));
