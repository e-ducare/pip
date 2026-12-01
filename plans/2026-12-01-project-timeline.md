# Project timeline

## Problem

After an Applicant submits a Project Request, nobody can see where the project stands. The app has no record of phases, owners or deadlines. `infrastructure_form` stores the request answers but no project metadata such as program, type or name. The form's "Funds needed by" date is required but never saved.

The project page needs a timeline of the 12 [phases](../AGENTS.md#phases): which phases are done, which phase is current, who owns it, what they must do, and when it is due.

## Depends on

- The `programs` and `program_managers` tables from #21 ([Users, roles, and invites](../.agents/notes/proposed/auth/2026-10-31-users-roles-invites.md)). `projects.program_id` references them. #21 also keeps the job of making a fresh database buildable.
- Phase-owner roles and per-program owners belong to [Phase owners are global roles with per-program owners](../.agents/notes/proposed/auth/2026-12-01-phase-owner-roles.md). This spec uses only the owner labels.

## Data

These tables replace `infrastructure_form`, `"Beneficiaries"` and `projected_costs`, which hold only test data. They also replace the `projects`, `beneficiaries` and `project_costs` tables planned in #21, so #21 creates only `programs` and `program_managers`.

This spec ships one migration, after #21's. It drops the three legacy tables and creates the three below.

```sql
projects          id uuid pk
                  program_id uuid not null → programs
                  type text not null check in ('infrastructure', 'sponsorship')
                  name text not null
                  funds_needed_by date not null
                  year int not null                 -- year of End of Fundraising, from funds_needed_by
                  program_manager_id text not null → users   -- the Applicant
                  created_by text not null → users           -- may be an E-ducare PM
                  created_at, updated_at
                  indexes on program_id, program_manager_id, created_by

project_requests  id uuid pk
                  project_id uuid not null → projects on delete cascade
                  submitted_by text not null → users
                  submitted_at timestamptz not null default now()
                  answers jsonb not null
                  index on (project_id, submitted_at)

project_phases    project_id uuid not null → projects on delete cascade
                  phase smallint not null check (phase between 1 and 12)
                  due_date date
                  completed_at timestamptz
                  completed_by text → users
                  pk (project_id, phase)
```

- **Request document.** A Project Request is one document: the text answers, beneficiaries and projected costs. `answers` holds all of it. Each submission or resubmission adds a row, and the newest row is the current request.
- **Infrastructure answers:**

  ```ts
  type InfrastructureAnswers = {
    situation: string;
    risk: string;
    goal: string;
    missionAdherence: string;
    change: string;
    sustainability: string;
    additionalInfo: string;
    beneficiaries: {
      name: string;
      familyMembers: number | null;
      age: number | null;
      info: string;
    }[];
    costs: {
      description: string;
      amount: number | null;
      category: "NRC" | "RC" | null;
    }[];
  };
  ```

  The route maps the form payload into this shape: `mission` → `missionAdherence`, `people` → `beneficiaries`. Number fields convert as the current route's `toNumber` does. Blank starter rows are dropped, as today.

- **Validation** is a hand-written function next to the route; no schema library. It rejects the request with 400 when a required text answer is empty (all except `additionalInfo`), a number field is not a finite number, or a category is not `NRC`, `RC` or empty.
- **Current phase** is the lowest `phase` whose `completed_at` is null. No other column stores it. When all 12 are complete, the project has no current phase.
- **Deadline override.** An admin changes `due_date` on one project's phase row. No UI in this spec.
- **Access.** RLS on, no policies, privileges revoked from `anon`, `authenticated` and `service_role`, as for every app table. The server checks access in SQL.

## Phase config

`src/lib/phases.ts` holds the 12 phases as constants:

| #   | Short label        | Owner (infrastructure)     | Action line                                     | Default deadline |
| --- | ------------------ | -------------------------- | ----------------------------------------------- | ---------------- |
| 1   | Request            | Applicant                  | Submit the Project Request.                     | 31 Jul, year − 1 |
| 2   | Approval           | Board                      | Approve the project and define milestones.      | 15 Aug, year − 1 |
| 3   | Dataroom           | Applicant                  | Upload the project documents to the Dataroom.   | 31 Aug, year − 1 |
| 4   | L&F Check          | L&F Director               | Check the Dataroom documents.                   | 8 Sep, year − 1  |
| 5   | Sign-off           | Board                      | Sign off the project.                           | 15 Sep, year − 1 |
| 6   | Marketing          | Marketing Director         | Run the marketing activities.                   | 30 Sep, year − 1 |
| 7   | Fundraising        | Fundraising Director       | Run the fundraising activities.                 | 15 Oct, year − 1 |
| 8   | End of Fundraising | Fundraising Director       | Compare money raised with the milestone budget. | 30 Dec, year     |
| 9   | Send Money         | Fundraising Director       | Send the money to the beneficiaries.            | none             |
| 10  | Implementation     | Applicant                  | Implement the project.                          | none             |
| 11  | Monitoring         | Board and Department Heads | Monitor and evaluate the project.               | none             |
| 12  | Communicate        | Marketing Director         | Report results to stakeholders.                 | none             |

- Each phase also has its full name from AGENTS.md.
- `year` is `projects.year`: the year of the latest End of Fundraising (30 Dec) on or before `funds_needed_by`. It is the year of `funds_needed_by` when that date is on or after 30 Dec, and the year before otherwise. Fundraising then always ends by the date the Applicant needs the money.
- Phases 1–7 fall in the year before `year`. End of Fundraising is the "30 Dec +1" on the slides.

  | Funds needed by | year | Request due | End of Fundraising |
  | --------------- | ---- | ----------- | ------------------ |
  | 31 Dec 2026     | 2026 | 31 Jul 2025 | 30 Dec 2026        |
  | 15 Mar 2027     | 2026 | 31 Jul 2025 | 30 Dec 2026        |
  | 31 Dec 2027     | 2027 | 31 Jul 2026 | 30 Dec 2027        |

- Owners are a separate map per project type: `owners: Record<ProjectType, readonly string[]>`. A test checks that each list has 12 entries. Sponsorship copies the infrastructure list until someone names the phases that differ.

## Submit

The infrastructure form gains:

- **Project name**, required.
- **Program**, required: the user's programs; admins see all.
- **Program manager**, required: defaults to the user if they manage the chosen program; otherwise a picker of that program's managers.
- **Funds needed by** already exists and becomes part of the submission.

`projects/new/page.tsx` becomes a server component that loads the user's programs and each program's managers and passes them to the client form, as the admin pages do. A program with no managers is a disabled option in the Program picker, labelled "No program manager yet".

`POST /api/submissions` runs one transaction:

1. Check that the user is an admin or manages the program, that `program_manager_id` manages the program, that `name` is not empty, and that `fundsNeededBy` is a valid date. Validate `answers` as above.
2. Insert `projects` with `year` computed from `funds_needed_by` as in [Phase config](#phase-config).
3. Insert the first `project_requests` row.
4. Insert 12 `project_phases` rows. Phase 1 gets `completed_at = now()` and `completed_by` = the user. Phases 1–8 get their default `due_date`.
5. Return `{ ok: true, projectId }`.

The success screen links to `/protected/projects/<projectId>`.

## Timeline UI

`/protected/projects/[id]` loads the project and its phase rows and shows the project name and `ProjectTimeline` above the existing form. The form stays as it is, including the `?role=` placeholder. Showing the saved answers in it belongs to the review feedback work (#10).

Visual reference: [mockup](2026-12-01-project-timeline-mockup.html). The spec text wins where they differ.

- **Desktop (`md` and up):** a horizontal stepper. Each step shows the short label, owner and due date. Completed steps are a green check, the current step a blue ring, later steps grey.
- **Mobile:** the same steps as a vertical list, one row per phase: label · owner · due date.
- **Card** under the stepper on desktop, above the list on mobile:

  > **Waiting on the Board**
  > Approve the project and define milestones. Due 15 Aug.

  The title is "Waiting on the {owner}". No "Due" sentence when the phase has no due date. No card when all phases are complete.

- **Due date colour, current phase only.** Normal when more than 7 days remain. Amber from 7 days before through the due date. Red from the day after. Colour only, no extra word. The same colour applies to the date in the stepper and in the card.
- Dates compare as calendar dates in UTC. They display as `15 Aug`, or `30 Dec 2027` when the year differs from the current year.
- **Who can open the page:** admins, Board members, the project's creator, its program manager, and the managers of its program. Anyone else gets a 404.

## Tests

Vitest, on pure functions in `src/lib/phases.ts` and the answers validator next to the route:

- `year` from `funds_needed_by`: 30 Dec 2026 and 31 Dec 2026 give 2026; 29 Dec 2026 and 15 Mar 2027 give 2025 and 2026.
- Default due dates for year 2027: phase 1 is 31 Jul 2026, phase 8 is 30 Dec 2027, phases 9–12 are null.
- Current phase from phase rows: first incomplete phase; none when all are complete.
- Due colour: 8 days before is normal, 7 days before is amber, the due day is amber, the day after is red.
- Each owner list has 12 entries.
- Answers validation: maps form keys, drops blank rows, rejects an empty required answer, a non-numeric amount and an unknown category.

## Out of scope

Each gets its own spec:

- Completing a phase from the UI, such as Board approval. Until then, phases advance only by editing `project_phases`.
- Editing deadlines from the UI.
- Showing the saved request on the project page.
- Phase emails, reminders and "Waiting on you". See the phase-owner-roles note.
- Feedback loops and statuses: Needs Revision, Needs Milestone Revision.
- The sponsorship form.

## Risks

- Previews use the production database, so a preview submission creates a real project with phase rows.
- A project whose `funds_needed_by` is too close opens with red dates; for example, submitted 1 Dec 2026 needing funds by 31 Dec 2026. That is accurate, and admins can override `due_date`.
- `answers` has no database-level schema. A bug in server validation can store a malformed request.
