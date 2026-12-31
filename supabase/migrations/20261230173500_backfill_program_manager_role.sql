-- Backfill the program_manager role for users already assigned in public.program_managers.
-- Preserves any existing roles (such as admin or board) in the comma-separated role column.

begin;

update public."user" u
set role = case
  when u.role is null or btrim(u.role) = '' then 'program_manager'
  when 'program_manager' = any(string_to_array(replace(u.role, ' ', ''), ',')) then u.role
  else u.role || ',program_manager'
end
where exists (
  select 1 from public.program_managers pm
  where pm.user_id = u.id
);

commit;
