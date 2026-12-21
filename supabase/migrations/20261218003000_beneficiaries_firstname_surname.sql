-- Split public.beneficiaries.name into firstname and surname.
begin;

alter table public.beneficiaries
  add column firstname text,
  add column surname text;

update public.beneficiaries
set
  firstname = coalesce(nullif(btrim(split_part(btrim(name), ' ', 1)), ''), btrim(name)),
  surname = case
    when position(' ' in btrim(name)) > 0
      then coalesce(nullif(btrim(substr(btrim(name), position(' ' in btrim(name)) + 1)), ''), '-')
    else '-'
  end
where firstname is null or surname is null;

alter table public.beneficiaries
  alter column firstname set not null,
  alter column surname set not null,
  add constraint beneficiaries_firstname_nonempty check (length(btrim(firstname)) > 0),
  add constraint beneficiaries_surname_nonempty check (length(btrim(surname)) > 0),
  drop column name;

commit;
