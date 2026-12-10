# Agent Note: Phase owners are global roles with per-program owners

Status: proposed — option chosen, not built; the timeline spec comes first

## Problem

Each phase of the [PIP](../../../../AGENTS.md#phases) has an owner, such as the Board or the Fundraising Director. The project timeline shows "Waiting on the <owner>". Phase emails and deadline reminders (#11) must reach the people behind that owner. A role name alone does not say who those people are.

E-ducare has several people in some director roles, such as several Marketing Directors. A program in Tanzania and a program in Vietnam can have different directors.

The owner of a phase can differ by project type. Infrastructure and sponsorship projects share the 12 phases but not always the same owners.

## Proposal

1. Phase owners are global roles on the user, like `admin` and `board` in [Users, roles, and invites](2026-10-31-users-roles-invites.md). Add `lf_director`, `marketing_director` and `fundraising_director`. A new role is one more string; the role column is text, so no migration.
2. The code holds one hard-coded owner list per project type: for each phase, the role that owns it. Sponsorship copies the infrastructure owners until someone names the phases that differ.
3. The program form gets an optional user picker for each phase-owner role. The picker lists only users who hold that role. Picks are stored in `program_phase_owners (program_id, role, user_id)`, with several users per role allowed.
4. The people who own a phase of a project in program P:
   - If P has `program_phase_owners` rows for the role, those users.
   - Otherwise, every user who holds the role.
   - Applicant phases: the project's creator and the managers of P.
   - Phase 11 (Board and Department Heads): `board` plus the owners of every director role, resolved as above.
5. Phase emails go to those people. The timeline shows "Waiting on you" when the signed-in user is one of them.

`board` is not pickable per program; the whole Board owns its phases.

Emails and reminders get their own spec. This note settles only who the owner is.

## Alternatives considered

- **Global role holders only.** Lost because there are several Marketing Directors, and every one of them would get every program's emails.
- **Per-program owners only, no global default.** Lost because every program would need every picker filled before its projects could move, and a missed picker would email nobody.
- **Pick owners per project at approval.** The Board assigns owners in phase 2. Lost because it adds work to every project when the program already decides who is responsible.
- **Named people in the hard-coded list.** Lost because the repository is public and keeps staff names out of code.

## Acceptance criteria

- An admin can give a user any phase-owner role on the users page.
- An admin can pick zero or more owners per phase-owner role on the program form, from users who hold that role.
- For a project in any phase, the app lists the owners using the rules in Proposal step 4.
- A user who owns the current phase sees "Waiting on you" on the timeline.

## Risks

- Projects do not link to programs yet, so per-program owners and Applicant program managers cannot apply until that link exists. Until then, only global role holders and the project's creator apply.
- A user who loses a role keeps their `program_phase_owners` rows. Resolution must ignore rows whose user no longer holds the role, or removing the role must delete them.
- A role with no program pick falls back to every holder. With several Marketing Directors, a forgotten picker sends one program's emails to all of them. The programs page should show which roles use the fallback.
- A phase with no owner at all emails nobody. The admin pages should make that visible.
