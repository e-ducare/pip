# Implementation Plan: Database Schema & Feedback Loop Wiring

## Goal Description

Connect the project creation, reviewer feedback, and applicant revision flow to PostgreSQL (Supabase) using a standalone migration and server-side APIs:

1. **Standalone migration** creating `public.programs`, `public.projects`, `public.infrastructure_requests`, `public.beneficiaries`, `public.project_costs`, `public.project_reviews`, and `public.project_review_items`, referencing the existing `public."user"(id)` table from [20260914114448_better_auth.sql](file:///c:/Users/Zephan/Downloads/React%20Form/pip/supabase/migrations/20260914114448_better_auth.sql).
2. **Program selector + `title` / `location` fields** in `/protected/projects/new` and [infrastructure-form.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/infrastructure-form.tsx).
3. **End-to-end APIs & `/protected/projects/[id]` wiring** for [feedback-reviewer](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-reviewer/page.tsx) and [feedback-applicant](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-applicant/page.tsx).

---

## Migration Safety & Rollback

> [!IMPORTANT]
> **How Supabase handles errors and rollbacks:**
>
> - **Automatic rollback on SQL error:** Wrapping the migration in `BEGIN; ... COMMIT;` guarantees that if any statement fails, Postgres rolls back the entire file cleanly with zero partial changes.
> - **Undoing after commit:** Supabase migrations are forward-only. Because this migration creates new tables without dropping existing data, you can undo it by applying a follow-up migration that drops the new tables in reverse dependency order (`DROP TABLE IF EXISTS public.project_review_items, public.project_reviews, public.project_costs, public.beneficiaries, public.infrastructure_requests, public.projects, public.programs CASCADE;`).
> - **Existing tables preserved:** Legacy dashboard tables (`infrastructure_form`, `"Beneficiaries"`, `projected_costs`) are left untouched by this migration so existing test rows are not lost before cutover.

---

## Table Structure, Keys & Relationships

```mermaid
erDiagram
    user ||--o{ programs : "manages (1-to-many via manager_id)"
    user ||--o{ projects : "creates (via created_by)"
    user ||--o{ project_reviews : "reviews (via reviewed_by)"
    programs ||--o{ projects : "contains (via program_id)"
    projects ||--o| infrastructure_requests : "1-to-1 when project_type = infrastructure"
    projects ||--o{ beneficiaries : "has many (cascade delete)"
    projects ||--o{ project_costs : "has many (cascade delete)"
    projects ||--o{ project_reviews : "has many rounds (cascade delete)"
    project_reviews ||--o{ project_review_items : "has 10 field items (cascade delete)"

    user {
        text id PK "Better Auth existing table"
        text name "NOT NULL"
        text email UK "NOT NULL"
        boolean emailVerified "NOT NULL"
    }

    programs {
        uuid id PK "DEFAULT gen_random_uuid()"
        text name UK "NOT NULL"
        text manager_id FK "NOT NULL -> user(id)"
        timestamptz created_at "NOT NULL DEFAULT now()"
        timestamptz updated_at "NOT NULL DEFAULT now()"
    }

    projects {
        uuid id PK "DEFAULT gen_random_uuid()"
        uuid program_id FK "NOT NULL -> programs(id)"
        text created_by FK "NOT NULL -> user(id)"
        text project_type "NOT NULL CHECK (infrastructure | sponsorship)"
        text title "NOT NULL"
        text reference_code UK "nullable, e.g. INF-2026-014"
        text location "NOT NULL DEFAULT ''"
        text status "NOT NULL DEFAULT 'submitted'"
        integer current_round "NOT NULL DEFAULT 1, >= 1"
        timestamptz created_at "NOT NULL DEFAULT now()"
        timestamptz updated_at "NOT NULL DEFAULT now()"
    }

    infrastructure_requests {
        uuid project_id PK,FK "-> projects(id) CASCADE"
        text situation "NOT NULL"
        text risk "NOT NULL"
        text goal "NOT NULL"
        text mission_adherence "NOT NULL"
        text change "NOT NULL"
        text sustainability "NOT NULL"
        date funds_needed_by "NOT NULL (YYYY-MM-DD)"
        text additional_info "NOT NULL DEFAULT ''"
    }

    beneficiaries {
        uuid id PK "DEFAULT gen_random_uuid()"
        uuid project_id FK "NOT NULL -> projects(id) CASCADE"
        text name "NOT NULL"
        text additional_info "nullable"
        integer family_members "NOT NULL CHECK (>= 1)"
        integer age "NOT NULL CHECK (0..117)"
        integer sort_order "NOT NULL DEFAULT 0, >= 0"
    }

    project_costs {
        uuid id PK "DEFAULT gen_random_uuid()"
        uuid project_id FK "NOT NULL -> projects(id) CASCADE"
        text description "NOT NULL"
        numeric amount "numeric(12,2) NOT NULL CHECK (>= 0)"
        text category "NOT NULL CHECK (NRC | RC)"
        integer sort_order "NOT NULL DEFAULT 0, >= 0"
    }

    project_reviews {
        uuid id PK "DEFAULT gen_random_uuid()"
        uuid project_id FK "NOT NULL -> projects(id) CASCADE"
        integer round_number "NOT NULL CHECK (>= 1)"
        text reviewed_by FK "nullable -> user(id)"
        text outcome "NOT NULL DEFAULT 'in_progress'"
        timestamptz date_sent "nullable (set on submit)"
        timestamptz created_at "NOT NULL DEFAULT now()"
    }

    project_review_items {
        uuid id PK "DEFAULT gen_random_uuid()"
        uuid review_id FK "NOT NULL -> project_reviews(id) CASCADE"
        text field_key "NOT NULL CHECK (10 allowed keys)"
        text status "NOT NULL DEFAULT 'pending'"
        text feedback "NOT NULL DEFAULT ''"
        boolean is_locked "NOT NULL DEFAULT false"
    }
```

---

## Proposed Changes

### 1. Supabase Migration (`pip/supabase/`)

#### [NEW] `pip/supabase/migrations/<timestamp>_projects_and_reviews.sql`

Creates 7 new tables inside a single `BEGIN; ... COMMIT;` transaction. Below is the complete specification for every table, field, data type, constraint, and index.

##### Table 1: `public.programs`

Stores E-ducare programs. Enforces **1-to-many** ownership: one manager (`public."user"`) can own many programs, while each program has one manager.

| Field Name   | Postgres Type | Null / Default                       | Constraints & Keys                          | Notes                                                                       |
| ------------ | ------------- | ------------------------------------ | ------------------------------------------- | --------------------------------------------------------------------------- |
| `id`         | `uuid`        | `NOT NULL DEFAULT gen_random_uuid()` | `PRIMARY KEY`                               | Program identifier                                                          |
| `name`       | `text`        | `NOT NULL`                           | `UNIQUE`, `CHECK (length(btrim(name)) > 0)` | Prevents blank/duplicate program names                                      |
| `manager_id` | `text`        | `NOT NULL`                           | `REFERENCES public."user"(id)`              | Indexed (`programs_manager_id_idx`); restricts delete if user owns programs |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()`             | —                                           | Creation timestamp                                                          |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()`             | —                                           | Updated on edits                                                            |

##### Table 2: `public.projects`

Shared parent table for all project types (`infrastructure` now, `sponsorship` later). Holds workflow state and shared metadata.

| Field Name       | Postgres Type | Null / Default                       | Constraints & Keys                                              | Notes                                                     |
| ---------------- | ------------- | ------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------- |
| `id`             | `uuid`        | `NOT NULL DEFAULT gen_random_uuid()` | `PRIMARY KEY`                                                   | Used in `/protected/projects/[id]`                        |
| `program_id`     | `uuid`        | `NOT NULL`                           | `REFERENCES public.programs(id)`                                | Indexed (`projects_program_id_idx`)                       |
| `created_by`     | `text`        | `NOT NULL`                           | `REFERENCES public."user"(id)`                                  | Indexed (`projects_created_by_idx`); author of submission |
| `project_type`   | `text`        | `NOT NULL`                           | `CHECK (project_type IN ('infrastructure', 'sponsorship'))`     | Determines which child detail table applies               |
| `title`          | `text`        | `NOT NULL`                           | `CHECK (length(btrim(title)) > 0)`                              | Project Name from form                                    |
| `reference_code` | `text`        | `NULL`                               | `UNIQUE`                                                        | Optional human-readable code (e.g., `INF-2026-014`)       |
| `location`       | `text`        | `NOT NULL DEFAULT ''`                | —                                                               | Where the project takes place                             |
| `status`         | `text`        | `NOT NULL DEFAULT 'submitted'`       | `CHECK (status IN ('submitted', 'needs_revision', 'approved'))` | Indexed (`projects_status_idx`); drives UI mode           |
| `current_round`  | `integer`     | `NOT NULL DEFAULT 1`                 | `CHECK (current_round >= 1)`                                    | Incremented when applicant resubmits                      |
| `created_at`     | `timestamptz` | `NOT NULL DEFAULT now()`             | —                                                               | Submission timestamp                                      |
| `updated_at`     | `timestamptz` | `NOT NULL DEFAULT now()`             | —                                                               | Updated on review/revision                                |

##### Table 3: `public.infrastructure_requests`

1-to-1 child table storing fields specific to infrastructure projects (`sponsorship_requests` will mirror this pattern later).

| Field Name          | Postgres Type | Null / Default        | Constraints & Keys                                                | Notes                                                      |
| ------------------- | ------------- | --------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------- |
| `project_id`        | `uuid`        | `NOT NULL`            | `PRIMARY KEY`, `REFERENCES public.projects(id) ON DELETE CASCADE` | Guarantees at most 1 infrastructure detail row per project |
| `situation`         | `text`        | `NOT NULL`            | `CHECK (length(btrim(situation)) > 0)`                            | Narrative field                                            |
| `risk`              | `text`        | `NOT NULL`            | `CHECK (length(btrim(risk)) > 0)`                                 | Narrative field                                            |
| `goal`              | `text`        | `NOT NULL`            | `CHECK (length(btrim(goal)) > 0)`                                 | Narrative field                                            |
| `mission_adherence` | `text`        | `NOT NULL`            | `CHECK (length(btrim(mission_adherence)) > 0)`                    | E-ducare mission alignment                                 |
| `change`            | `text`        | `NOT NULL`            | `CHECK (length(btrim(change)) > 0)`                               | Expected impact                                            |
| `sustainability`    | `text`        | `NOT NULL`            | `CHECK (length(btrim(sustainability)) > 0)`                       | Long-term plan & compliance                                |
| `funds_needed_by`   | `date`        | `NOT NULL`            | —                                                                 | Stores `YYYY-MM-DD` without timezone shift                 |
| `additional_info`   | `text`        | `NOT NULL DEFAULT ''` | —                                                                 | Optional notes                                             |

##### Table 4: `public.beneficiaries`

Child rows for Section `01 Beneficiaries` (many rows per project).

| Field Name        | Postgres Type | Null / Default                       | Constraints & Keys                                 | Notes                                    |
| ----------------- | ------------- | ------------------------------------ | -------------------------------------------------- | ---------------------------------------- |
| `id`              | `uuid`        | `NOT NULL DEFAULT gen_random_uuid()` | `PRIMARY KEY`                                      | Row identifier                           |
| `project_id`      | `uuid`        | `NOT NULL`                           | `REFERENCES public.projects(id) ON DELETE CASCADE` | Indexed (`beneficiaries_project_id_idx`) |
| `name`            | `text`        | `NOT NULL`                           | `CHECK (length(btrim(name)) > 0)`                  | Beneficiary name                         |
| `additional_info` | `text`        | `NULL`                               | —                                                  | Optional grade / household notes         |
| `family_members`  | `integer`     | `NOT NULL`                           | `CHECK (family_members >= 1)`                      | Matches HTML `min="1"`                   |
| `age`             | `integer`     | `NOT NULL`                           | `CHECK (age >= 0 AND age <= 117)`                  | Matches HTML `min="0" max="117"`         |
| `sort_order`      | `integer`     | `NOT NULL DEFAULT 0`                 | `CHECK (sort_order >= 0)`                          | Preserves table row order across reloads |

##### Table 5: `public.project_costs`

Child rows for Section `02 Summary of projected costs` (many rows per project).

| Field Name    | Postgres Type    | Null / Default                       | Constraints & Keys                                 | Notes                                          |
| ------------- | ---------------- | ------------------------------------ | -------------------------------------------------- | ---------------------------------------------- |
| `id`          | `uuid`           | `NOT NULL DEFAULT gen_random_uuid()` | `PRIMARY KEY`                                      | Row identifier                                 |
| `project_id`  | `uuid`           | `NOT NULL`                           | `REFERENCES public.projects(id) ON DELETE CASCADE` | Indexed (`project_costs_project_id_idx`)       |
| `description` | `text`           | `NOT NULL`                           | `CHECK (length(btrim(description)) > 0)`           | Item description                               |
| `amount`      | `numeric(12, 2)` | `NOT NULL`                           | `CHECK (amount >= 0)`                              | Exact currency decimal (avoids float rounding) |
| `category`    | `text`           | `NOT NULL`                           | `CHECK (category IN ('NRC', 'RC'))`                | Non-recurring vs. recurring cost               |
| `sort_order`  | `integer`        | `NOT NULL DEFAULT 0`                 | `CHECK (sort_order >= 0)`                          | Preserves table row order across reloads       |

##### Table 6: `public.project_reviews`

One row per review round on a project.

| Field Name     | Postgres Type | Null / Default                       | Constraints & Keys                                                 | Notes                                                               |
| -------------- | ------------- | ------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `id`           | `uuid`        | `NOT NULL DEFAULT gen_random_uuid()` | `PRIMARY KEY`                                                      | Review round ID                                                     |
| `project_id`   | `uuid`        | `NOT NULL`                           | `REFERENCES public.projects(id) ON DELETE CASCADE`                 | Indexed (`project_reviews_project_id_idx`)                          |
| `round_number` | `integer`     | `NOT NULL`                           | `CHECK (round_number >= 1)`, `UNIQUE (project_id, round_number)`   | Prevents duplicate review records for the same round                |
| `reviewed_by`  | `text`        | `NULL`                               | `REFERENCES public."user"(id)`                                     | Indexed (`project_reviews_reviewed_by_idx`); set when reviewer acts |
| `outcome`      | `text`        | `NOT NULL DEFAULT 'in_progress'`     | `CHECK (outcome IN ('in_progress', 'needs_revision', 'approved'))` | Summarizes round outcome                                            |
| `date_sent`    | `timestamptz` | `NULL`                               | —                                                                  | Timestamp when reviewer submits feedback                            |
| `created_at`   | `timestamptz` | `NOT NULL DEFAULT now()`             | —                                                                  | Round creation timestamp                                            |

##### Table 7: `public.project_review_items`

One row per reviewable field/section within a review round (10 keys per infrastructure review).

| Field Name  | Postgres Type | Null / Default                       | Constraints & Keys                                                                                                                                                                        | Notes                                                    |
| ----------- | ------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `id`        | `uuid`        | `NOT NULL DEFAULT gen_random_uuid()` | `PRIMARY KEY`                                                                                                                                                                             | Item ID                                                  |
| `review_id` | `uuid`        | `NOT NULL`                           | `REFERENCES public.project_reviews(id) ON DELETE CASCADE`                                                                                                                                 | Indexed (`project_review_items_review_id_idx`)           |
| `field_key` | `text`        | `NOT NULL`                           | `CHECK (field_key IN ('situation', 'risk', 'goal', 'mission', 'change', 'sustainability', 'beneficiaries', 'costs', 'fundsNeededBy', 'additionalInfo'))`, `UNIQUE (review_id, field_key)` | One decision per field per round                         |
| `status`    | `text`        | `NOT NULL DEFAULT 'pending'`         | `CHECK (status IN ('pending', 'approved', 'changes_requested'))`                                                                                                                          | Maps to UI `ReviewStatus`                                |
| `feedback`  | `text`        | `NOT NULL DEFAULT ''`                | `CHECK (status <> 'changes_requested' OR length(btrim(feedback)) > 0)`                                                                                                                    | Requires reviewer comment whenever changes are requested |
| `is_locked` | `boolean`     | `NOT NULL DEFAULT false`             | `CHECK (NOT is_locked OR status = 'approved')`                                                                                                                                            | Only prior-round `approved` items can be locked          |

##### Security & Operational Safeguards (All 7 New Tables)

- **RLS & Privileges:** Every new table runs `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` with zero browser policies and `REVOKE ALL ON TABLE ... FROM public, anon, authenticated, service_role;` so only the Next.js server (`pg` pool) accesses the database.
- **Explicit Indexes:** Postgres does not auto-index foreign keys, so explicit indexes are added on `programs(manager_id)`, `projects(program_id)`, `projects(created_by)`, `projects(status)`, `beneficiaries(project_id)`, `project_costs(project_id)`, `project_reviews(project_id)`, `project_reviews(reviewed_by)`, and `project_review_items(review_id)`.
- **`updated_at` Handling:** Server queries that modify `programs` or `projects` will explicitly set `updated_at = now()` in SQL (or use a shared `set_updated_at()` trigger).

---

### 2. Project Creation Flow (`/protected/projects/new`)

#### [MODIFY] [page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/page.tsx)

- Add a **Program selector** step _before_ the project type selection (`infrastructure` / `sponsorship`), loading the signed-in manager's programs (or disabling submit if none exist) and passing `programId` into `<InfrastructureForm />`.

#### [MODIFY] [infrastructure-form.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/infrastructure-form.tsx)

- Accept `programId: string` prop.
- Add required **Project name** (`title`) and **Location** (`location`) inputs at the top of the form.
- Include `programId`, `projectType: "infrastructure"`, `title`, `location`, and `fundsNeededBy` in the `POST /api/submissions` payload.

---

### 3. Submission, Review & Revision APIs

#### [MODIFY] [route.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/api/submissions/route.ts)

- Insert into `projects`, `infrastructure_requests`, `beneficiaries`, and `project_costs` inside a single SQL transaction, verifying the user manages `programId` (or is `admin`).
- Return `{ ok: true, projectId }`.

#### [NEW] `pip/src/app/api/projects/[id]/infrastructure-review/route.ts`

- `POST`: Verify reviewer role (`admin` for now, per prior decision). Validate that every `changes_requested` item has non-empty `feedback`. Preserve `is_locked = true` on items already approved in prior rounds. Save `project_reviews` + `project_review_items` and update `projects.status` (`'needs_revision'` or `'approved'`).

#### [NEW] `pip/src/app/api/projects/[id]/infrastructure-revise/route.ts`

- `PATCH`: Verify `session.user.id === project.created_by` and `project.status === 'needs_revision'`. Server-side allowlist updates **only** to fields marked `changes_requested` in the latest review round, replace `beneficiaries` / `project_costs` rows if flagged, increment `projects.current_round`, and reset `projects.status = 'submitted'`.

---

### 4. Dynamic Project Route (`/protected/projects/[id]`)

#### [MODIFY] [page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/page.tsx)

- Fetch `projects`, `infrastructure_requests`, `beneficiaries`, `project_costs`, and latest `project_reviews` + `project_review_items` on the server.
- Render `feedback-reviewer` (for `admin` when `status === 'submitted'`) or `feedback-applicant` (for project owner when `status === 'needs_revision'`) using reusable props instead of static mock imports.

---

## Verification Plan

### Automated Tests

- `npm run lint` (`vinext typegen && oxlint --type-aware --type-check`)
- `npm test` (`vitest run`) — add unit tests for submission validation and server-side revision allowlisting.
- `npm run build` (`vite build`) — verify all new routes and server loaders build cleanly.

### Manual Verification

- Apply migration in a transaction (`BEGIN; ... COMMIT;`) and verify tables + RLS in Supabase.
- Walk through `/protected/projects/new` (select Program -> select Infrastructure -> fill `title`, `location`, narrative, beneficiaries, costs, `fundsNeededBy` -> submit) -> review on `/protected/projects/[id]` -> revise on `/protected/projects/[id]` -> confirm DB state updates across rounds.
