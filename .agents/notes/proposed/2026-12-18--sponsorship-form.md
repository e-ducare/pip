# Implementation Plan: Sponsorship Form

> [!NOTE]
> Updated with final review decisions (**Duplicate row** included, **CSV Import** deferred for later) and the generated PostgreSQL ER schema diagram. Core implementation is complete pending database migration application and mandatory-field confirmation.

---

## 1. Key Decisions & Codebase Alignment

- **Resume route**: Saved `in_progress` forms resume directly at **`/protected/projects/[id]`** (no separate `/edit` route).
  - `status === 'in_progress'` → renders editable `SponsorshipForm` (or `InfrastructureForm`) pre-filled with saved data.
  - `status === 'submitted' | 'needs_revision' | 'approved'` → renders the existing view/review/revision flow.
- **Shared `<CurrencySelect />` component**: Extract `CURRENCY_META` and the selector from [infrastructure-form.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/infrastructure-form.tsx) into a shared component (e.g., `src/app/protected/projects/_components/currency-select.tsx`) reused by both `InfrastructureForm` and `SponsorshipForm`.
- **Shared `Save & Exit` action bar**: Add **Save & Exit** to **both** `SponsorshipForm` and `InfrastructureForm` via a reusable component (e.g., `src/app/protected/projects/_components/form-action-bar.tsx`).
  - Uses status **`'in_progress'`** on `public.projects.status` (replacing the earlier `'draft'` proposal): `('in_progress', 'submitted', 'needs_revision', 'approved')`.
  - **`Project Name`** must be non-empty before either **Save & Exit** or **Submit** — otherwise block and show: `"Project Name must be filled before Saving the form"`.
  - Allows incomplete/partial rows on **Save & Exit**.
  - On successful save: displays **`"Progress Saved"`** and **auto-redirects** to `/protected` (Dashboard) after a brief delay (e.g., ~1.5s, with a subtle fallback link `"Go to Dashboard now"`).
- **Dashboard (`/protected`)**: Needs to display two sections/lists (see Sketch C):
  1. **In Progress forms** (both `infrastructure` and `sponsorship`): **Date** (first time saved, i.e., `created_at`), **Program**, **Project Name**, and a **`Go to Form`** button linking to `/protected/projects/[id]`.
  2. **Submitted forms**: **Submission Date** (`submitted_at`), **Program**, **Project Name**, and current status badge (`Submitted`, `Needs Revision`, `Approved`).
- **Resume guard on `New Project → Sponsorship`**: If the user selects **New Project → Sponsorship** while an `in_progress` sponsorship form already exists, show a **"Resume Form"** screen with relevant context and redirect them to `/protected/projects/[id]` instead of opening a blank form.
- **Date Picker reuse**: Reuse `DateField` from [infrastructure-form.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/infrastructure-form.tsx#L675) for `Going to next grade` (it already enforces future-only dates via `day.value <= todayValue`). Add a `compact` prop + **portal-rendered popover** so the calendar dropdown isn't clipped inside the horizontally scrollable table.
- **Emails**: Deferred — email templates for both Sponsorship and Infrastructure will be designed later. Follow [dataroom-email.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/dataroom-email.ts) using a dedicated `SPONSORSHIP_REVIEWER_EMAIL` env var with a default fallback.
- **Program-specific fields (`Siblings at Canaan`)**: Keep as a standard column for now. A Google-Forms-style **Form Builder** will be designed separately later (no `custom_fields` JSONB needed yet).
- **Sponsorship Review Form**: Deferred until `sponsorship_form` is complete.

---

## 2. Suggestions, Flagged Issues & Remaining Open Questions

### Important Catches / Suggestions on Your Comments

1. **`InfrastructureForm` Save & Exit vs. Existing DB Constraints**:
   - In [20261210104500_projects_and_reviews.sql](file:///c:/Users/Zephan/Downloads/React%20Form/pip/supabase/migrations/20261210104500_projects_and_reviews.sql#L44-L54), `infrastructure_requests` has `NOT NULL` and `length(btrim(...)) > 0` checks on `situation`, `risk`, `goal`, `mission_adherence`, `change`, `sustainability`, and `funds_needed_by`.
   - To support **Save & Exit** with partial data on `InfrastructureForm`, the migration must relax those columns to nullable / allow empty strings when `status = 'in_progress'`, and enforce completeness on `Submit` in API validation.
2. **Add `submitted_at` to `public.projects`**:
   - Right now `public.projects` only has `created_at` and `updated_at`.
   - `created_at` works nicely as the **first saved date** for `In Progress` forms.
   - However, `updated_at` changes on every edit/review, so we should add a dedicated **`submitted_at timestamptz`** column to accurately store the **Date of submission** shown on the Dashboard.
3. **One `in_progress` Sponsorship Form: Per User, or Per User + Program?**
   - If a user manages **two programs** (e.g., Canaan and Program B), should an `in_progress` Sponsorship form for Canaan block them from starting a Sponsorship form for Program B?
   - **Suggestion:** Scope the resume guard to `(created_by, program_id, project_type = 'sponsorship', status = 'in_progress')`. If you prefer strictly one active sponsorship form per user across all programs, we can remove `program_id` from that check.
4. **Status Name Collision (`in_progress`)**:
   - [AGENTS.md](file:///c:/Users/Zephan/Downloads/React%20Form/pip/AGENTS.md#L109) mentions `In Progress` as a general workflow status label. Using `in_progress` specifically for _unsaved/unsent form drafts_ works technically — just worth updating the glossary later so post-funding implementation uses a distinct term (e.g., `implementing`) to avoid confusion.
5. **Free FX API Caveat for `VND` and `TZS`**:
   - Many popular free ECB-based FX APIs (like Frankfurter) **do not include `VND` or `TZS`**.
   - We should pick a provider that explicitly supports `VND`, `TZS`, `USD`, and `EUR` (e.g., `open.er-api.com` free tier or ExchangeRate-API / Open Exchange Rates), cache the response (e.g., 24h), and fail gracefully on `Save & Exit` if the API is temporarily unreachable.
6. **`Project Duration` Division-by-Zero Guard**:
   - `Monthly USD = Total USD / project_duration_months` and `Monthly EUR = Total EUR / project_duration_months`.
   - Require `project_duration_months` to be an integer `>= 1` on `Submit` (default suggestion: `12`). While `in_progress`, if blank or invalid, store `monthly_usd = null` / `monthly_eur = null` (or `0`) instead of crashing with divide-by-zero.

### Exchange Rates Explained (Option A vs. Option B)

- **Option A — Admin-managed fixed rates** _(for context)_: An admin types E-ducare's official budget rates into an Admin screen (e.g., `1 USD = 2,600 TZS`). They never change unless an admin updates them. Best if accounting requires fixed annual rates, but requires manual upkeep.
- **Option B — Live FX API with snapshot lock (Recommended for "latest rates")**:
  - **During `Save & Exit` (`in_progress`)**: Backend fetches the latest rate (cached) and recalculates USD/EUR previews in the DB.
  - **On `Submit`**: Backend fetches the latest rate **one final time**, calculates `total_usd`, `monthly_usd`, `total_eur`, `monthly_eur`, and **locks** `fx_rate_to_usd`, `fx_rate_to_eur`, and `fx_rate_locked_at` on `sponsorship_requests`.
  - **After `Submit`**: Those numbers stay **constant** and do not drift with future exchange rate swings, keeping submitted budgets auditable.

### Remaining Open Questions (To Confirm Later)

1. **Mandatory fields on `Submit`**: Exact list of student columns that must be non-empty on `Submit` (you noted you'll confirm this). `Project Name` is already confirmed mandatory for both `Save & Exit` and `Submit`.
2. **Resume guard scope**: Per `(user + program)` (recommended) or strictly one `in_progress` sponsorship form per user across all programs?
3. **Project `Location` field**: Should Sponsorship also ask for `Location` (like `InfrastructureForm`)?
4. **CSV Import behavior**: On importing a CSV into the form, should it **append** rows to the existing table or offer a toggle (**Append** vs **Replace current rows**)?
5. **FX Rate provider & fallback**: Confirm Option B (refresh on Save & Exit, lock at Submit) and whether to cache rates in a small DB table (`exchange_rates`) so if the API is down we can still fall back to the last fetched rate.
6. **Student table row ordering & limits**: Confirm expected max rows (30–200+) and whether `Age` stays `0 < x < 116` (`1..115`).

---

## 3. Field Specification

### Project-Level Header Fields

| Field                         | Input Type           | `Save & Exit` (`in_progress`)       | `Submit`          | Notes                                                                                          |
| ----------------------------- | -------------------- | ----------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------- |
| Program                       | Read-only badge      | Required (from Step 1)              | Required          | `public.projects.program_id`                                                                   |
| **Project Name**              | Text                 | **Required**                        | **Required**      | `public.projects.title`. Shows `"Project Name must be filled before Saving the form"` if empty |
| Location                      | Text                 | Optional                            | TBD               | Matches `InfrastructureForm`                                                                   |
| **Currency**                  | `<CurrencySelect />` | Required (default `USD`)            | Required          | Reused from `InfrastructureForm` (`VND`, `TZS`, `USD`, `EUR`)                                  |
| **Project Duration (months)** | Integer (`>= 1`)     | Optional (recommended default `12`) | Required (`>= 1`) | Divisor for `Monthly USD` and `Monthly EUR`                                                    |

### Per-Student Tabular Fields (19 Input Columns + 1 Calculated Column)

| #   | Field                     | Type                  | Validation / Notes                                                                                              |
| --- | ------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | First Name                | Text                  | Mandatory list TBD                                                                                              |
| 2   | Surname                   | Text                  | Mandatory list TBD                                                                                              |
| 3   | Name of School            | Text                  | Mandatory list TBD                                                                                              |
| 4   | Age                       | Integer               | `0 < x < 116` (`1..115`)                                                                                        |
| 5   | Grade                     | Text                  | **Must be Text** (e.g., `"Grade 5"`, `"3rd year"`, `"Clinical Officer 2nd year"`)                               |
| 6   | Going to next grade       | Date (`DD/MM/YYYY`)   | **Future dates only**. Reuses `DateField` (compact + portal). Stored as ISO `date`                              |
| 7   | Siblings in Total         | Integer (`>= 0`)      | Numeric integer (`>= 0`)                                                                                        |
| 8   | Siblings at Canaan        | Integer (`>= 0`)      | Numeric integer (`>= 0`). Kept as standard column until Form Builder is built                                   |
| 9   | **Boarding**              | Toggle (`Yes` / `No`) | Boolean (`is_boarding`). Replaces separate Boarding / Without Boarding columns                                  |
| 10  | **School Fee**            | Numeric (`>= 0`)      | **Optional** — singular column paired with `Boarding` toggle. Blank → `0`                                       |
| 11  | Uniform/Clothes cost      | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 12  | Girls' Needs cost         | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 13  | Health Insurance Cost     | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 14  | Stationary/Books Cost     | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 15  | Transportation Cost       | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 16  | Pocket Money              | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 17  | National Exams Costs      | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 18  | Food Costs                | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 19  | Care Costs                | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 20  | Other                     | Numeric (`>= 0`)      | **Optional**. Blank → `0`                                                                                       |
| 21  | **Total in `{currency}`** | Read-only calculated  | Live sum of columns #10–#20. Re-computed server-side. `step="1"` for `VND`/`TZS`, `step="0.01"` for `USD`/`EUR` |

### Backend-Only Calculated Fields (Hidden from Applicant UI)

Computed server-side on **both** `Save & Exit` and `Submit`:

- **Per student row** (`sponsorship_students`):
  - `total_local` = sum of all 11 cost columns (#10–#20)
  - `total_usd` = `round(total_local * fx_rate_to_usd, 2)`
  - `monthly_usd` = `round(total_usd / project_duration_months, 2)`
  - `total_eur` = `round(total_local * fx_rate_to_eur, 2)`
  - `monthly_eur` = `round(total_eur / project_duration_months, 2)`
- **Project-level aggregate** (`sponsorship_requests`):
  - `total_local`, `total_usd`, `monthly_usd`, `total_eur`, `monthly_eur` = `SUM` across all student rows (rounded to 2 decimal places).

---

## 4. Row Duplication (30+ Rows)

1. **Duplicate Row button** (per row, next to Delete):
   - Clones the row's `School`, `Grade`, `Next Grade Date`, `Boarding`, and all 11 cost columns into a new row right below it, leaving `First Name`, `Surname`, `Age`, `Siblings Total`, and `Siblings at Canaan` blank for quick entry of classmates.
2. **CSV / Excel Import (Deferred)**:
   - Not added in this iteration — structure and field naming to be reviewed before implementing.

---

## 5. Page & Flow Sketches

### 5.1 User Journey

```mermaid
flowchart LR
    D["Dashboard (/protected)\nIn Progress & Submitted Forms"] -->|"New project"| S1["Step 1: Select Program"]
    D -->|"Go to Form"| FORM["Sponsorship Form\n(/protected/projects/[id])"]
    S1 --> S2["Step 2: Select Type\n(Sponsorship)"]
    S2 -->|"No in_progress form"| FORM
    S2 -->|"Existing in_progress form"| RESUME["Resume Form Prompt\n-> /protected/projects/[id]"]
    RESUME --> FORM
    FORM -->|"Save & Exit\n('Progress Saved' + auto-redirect)"| D
    FORM -->|"Submit"| CONF["Confirmation Page\n'Your form has been submitted.'"]
    CONF -->|"Go to Dashboard"| D
```

### 5.2 Wide Tabular Spreadsheet View

```text
+------------------------------------------------------------------------------------------------------+
| [Logo] E-DUCARE / SPONSORSHIP FORM                                                 [ In Progress ]   |
| Project Funding                                                                                      |
+------------------------------------------------------------------------------------------------------+
| Program: Canaan (Tanzania)   [Change]                                                                |
|                                                                                                      |
| Project Name * [ Canaan Sponsorship 2026b         ]  Location          [ Arusha, Tanzania          ] |
| Currency *     [ Tanzanian Shilling (TZS)     v ]  Project Duration* [ 12 ] months                 |
+------------------------------------------------------------------------------------------------------+
| 01  Sponsored Students & Costs (in TZS)                                                                |
|     32 students · Scroll horizontally for details & cost columns -->                                 |
+----------------------+----------------------------------------------------+--------------------------+
| STICKY LEFT          | HORIZONTALLY SCROLLABLE                            | STICKY RIGHT             |
+---+----------+-------+-----------+-----+-------+------------+------+------+-------------+------------+
| # | First    | Sur-  | School    | Age | Grade | Going to   | Sib. | Brd? | ...Costs    | Total TZS  |
|   | Name     | name  | Name      |     |       | Next Grade | Tot/ | Y/N  | School Fee  | + Actions  |
|   |          |       |           |     |       | DD/MM/YYYY | Can. |      | + 10 cols   |            |
+---+----------+-------+-----------+-----+-------+------------+------+------+-------------+------------+
| 1 | [Amina ] | [M..] | [Canaan.] | [14]| [Gr 7]| [01/01/27] | [3|1]| [No ]| [150,000].. | 250,000    |
|   |          |       |           |     |       |            |      |      |             | [dup] [x]  |
| 2 | [John  ] | [K..] | [Arusha.] | [19]| [Clin]| [15/01/27] | [2|0]| [Yes]| [400,000].. | 400,000    |
|   |          |       |           |     |       |            |      |      |             | [dup] [x]  |
+---+----------+-------+-----------+-----+-------+------------+------+------+-------------+------------+
| TOTALS (All Students)                                                                   | 650,000 TZS|
+------------------------------------------------------------------------------------------------------+
| [ + Add student ]                                                                                    |
+------------------------------------------------------------------------------------------------------+
| * Project Name is required to Save & Exit or Submit                                                  |
| (inline alert if empty: "Project Name must be filled before Saving the form")                        |
|                                                       [ Save & Exit ]   [ Submit Request -> ]        |
+------------------------------------------------------------------------------------------------------+
```

**Scrollable Cost Columns Header Grouping (columns 10–20):**

```text
+-----------------------------------------------------------------------------------------------------+
| School          | Clothing & Care                     | Supplies & Living        | Exams & Other    |
+-----------------+------------+-----------+------------+----------+------+--------+---------+--------+
| School Fee      | Uniform /  | Girls'    | Health     | Station. | Food | Care   | Nat.    | Other  |
| (paired w/ Brd) | Clothes    | Needs     | Insurance  | / Books  | Trans| Pocket | Exams   |        |
+-----------------+------------+-----------+------------+----------+------+--------+---------+--------+
```

### 5.3 Confirmation Page (Approved)

```text
+------------------------------------------------------------------+
|   ( ✓ )                                                          |
|                                                                  |
|   REQUEST RECEIVED                                               |
|   Your form has been submitted.                                  |
|                                                                  |
|   Your sponsorship request (Canaan Sponsorship 2026b · 32        |
|   students) has been saved and sent for review.                  |
|                                                                  |
|   [ Go to Dashboard -> ]     View project details ↗              |
+------------------------------------------------------------------+
```

_(Also used as a transient banner/toast state for `Save & Exit`: `"Progress Saved — redirecting to Dashboard..."`)_

### 5.4 Dashboard (`/protected`) — In Progress & Submitted Forms

```text
+------------------------------------------------------------------+
| Welcome <User Name>                            [ + New project ] |
+------------------------------------------------------------------+
| In Progress                                                      |
| +--------------------------------------------------------------+ |
| | Sponsorship Form In Progress                   [ In Progress]| |
| | Project: Canaan Sponsorship 2026b                            | |
| | Program: Canaan · Saved on 18 Dec 2026        [ Go to Form ] | |
| +--------------------------------------------------------------+ |
| | Infrastructure Form In Progress                [ In Progress]| |
| | Project: Lengiloriti Lab                                     | |
| | Program: Lengiloriti · Saved on 16 Dec 2026   [ Go to Form ] | |
| +--------------------------------------------------------------+ |
|                                                                  |
| Submitted                                                        |
| +--------------------------------------------------------------+ |
| | Lengiloriti Classroom · Infrastructure           [ Submitted ] |
| | Program: Lengiloriti · Submitted on 12 Dec 2026   [ View -> ]| |
| +--------------------------------------------------------------+ |
+------------------------------------------------------------------+
```

### 5.5 Resume Form Guard (`New Project → Sponsorship` with existing `in_progress` form)

```text
+------------------------------------------------------------------+
|   You already have a Sponsorship Form in progress                |
|                                                                  |
|   Project: Canaan Sponsorship 2026b                              |
|   Program: Canaan · Started on 18 Dec 2026                       |
|                                                                  |
|   Please finish and submit your current form before starting     |
|   another sponsorship request.                                   |
|                                                                  |
|   [ Resume Form -> ]           Back to Dashboard                 |
+------------------------------------------------------------------+
```

---

## 6. Database Schema Sketch (PostgreSQL / Supabase)

![PIP Database Schema — Sponsorship & In-Progress Projects](./sponsorship-db-schema.jpg)

```mermaid
erDiagram
    programs ||--o{ projects : "1 program -> many projects"
    projects ||--o| sponsorship_requests : "1-to-1 sponsorship header"
    projects ||--o{ sponsorship_students : "1 project -> many students"

    projects {
        uuid id PK
        uuid program_id FK
        text created_by FK
        text project_type "'infrastructure' | 'sponsorship'"
        text title "required for in_progress & submitted"
        text location
        text currency "'VND' | 'TZS' | 'USD' | 'EUR'"
        text status "'in_progress' | 'submitted' | 'needs_revision' | 'approved'"
        timestamptz created_at "first saved date"
        timestamptz submitted_at "submission date (nullable)"
        timestamptz updated_at
    }

    sponsorship_requests {
        uuid project_id PK_FK
        integer project_duration_months
        numeric fx_rate_to_usd
        numeric fx_rate_to_eur
        timestamptz fx_rate_locked_at "set on Submit"
        numeric total_local
        numeric total_usd
        numeric monthly_usd
        numeric total_eur
        numeric monthly_eur
    }

    sponsorship_students {
        uuid id PK
        uuid project_id FK
        text firstname
        text surname
        text school_name
        integer age
        text grade
        date next_grade_date
        integer siblings_total
        integer siblings_at_canaan
        boolean is_boarding
        numeric cost_school_fee
        numeric cost_uniform_clothes
        numeric cost_girls_needs
        numeric cost_health_insurance
        numeric cost_stationary_books
        numeric cost_transportation
        numeric cost_pocket_money
        numeric cost_national_exams
        numeric cost_food
        numeric cost_care
        numeric cost_other
        numeric total_local
        numeric total_usd
        numeric monthly_usd
        numeric total_eur
        numeric monthly_eur
        integer sort_order
    }
```

### Draft Migration SQL Sketch

```sql
begin;

-- 1. Extend projects.status with 'in_progress' and track submitted_at separately from created_at
alter table public.projects
  drop constraint if exists projects_status_check;

alter table public.projects
  add constraint projects_status_check
  check (status in ('in_progress', 'submitted', 'needs_revision', 'approved'));

alter table public.projects
  add column if not exists submitted_at timestamptz;

-- Backfill submitted_at for existing already-submitted projects
update public.projects
set submitted_at = created_at
where submitted_at is null and status <> 'in_progress';

-- 2. Relax infrastructure_requests constraints so Save & Exit works on partial Infrastructure forms
--    (Completeness enforced in API/validation when transitioning to 'submitted'.)
alter table public.infrastructure_requests
  drop constraint if exists infrastructure_requests_situation_check,
  drop constraint if exists infrastructure_requests_risk_check,
  drop constraint if exists infrastructure_requests_goal_check,
  drop constraint if exists infrastructure_requests_mission_adherence_check,
  drop constraint if exists infrastructure_requests_change_check,
  drop constraint if exists infrastructure_requests_sustainability_check,
  alter column funds_needed_by drop not null;

-- 3. Sponsorship request header, duration, FX snapshot & project-level aggregates
create table public.sponsorship_requests (
  project_id uuid not null primary key references public.projects (id) on delete cascade,
  project_duration_months integer check (project_duration_months is null or project_duration_months >= 1),
  fx_rate_to_usd numeric(14, 8) check (fx_rate_to_usd is null or fx_rate_to_usd > 0),
  fx_rate_to_eur numeric(14, 8) check (fx_rate_to_eur is null or fx_rate_to_eur > 0),
  fx_rate_locked_at timestamptz,
  total_local numeric(14, 2) not null default 0 check (total_local >= 0),
  total_usd numeric(14, 2) not null default 0 check (total_usd >= 0),
  monthly_usd numeric(14, 2) check (monthly_usd is null or monthly_usd >= 0),
  total_eur numeric(14, 2) not null default 0 check (total_eur >= 0),
  monthly_eur numeric(14, 2) check (monthly_eur is null or monthly_eur >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Sponsored students & itemized costs
create table public.sponsorship_students (
  id uuid not null default gen_random_uuid() primary key,
  project_id uuid not null references public.projects (id) on delete cascade,

  -- Identity & school details
  firstname text not null default '',
  surname text not null default '',
  school_name text not null default '',
  age integer check (age is null or (age > 0 and age < 116)),
  grade text not null default '',
  next_grade_date date,
  siblings_total integer check (siblings_total is null or siblings_total >= 0),
  siblings_at_canaan integer check (siblings_at_canaan is null or siblings_at_canaan >= 0),

  -- Boarding toggle + singular school fee + remaining cost breakdown
  is_boarding boolean not null default false,
  cost_school_fee numeric(12, 2) not null default 0 check (cost_school_fee >= 0),
  cost_uniform_clothes numeric(12, 2) not null default 0 check (cost_uniform_clothes >= 0),
  cost_girls_needs numeric(12, 2) not null default 0 check (cost_girls_needs >= 0),
  cost_health_insurance numeric(12, 2) not null default 0 check (cost_health_insurance >= 0),
  cost_stationary_books numeric(12, 2) not null default 0 check (cost_stationary_books >= 0),
  cost_transportation numeric(12, 2) not null default 0 check (cost_transportation >= 0),
  cost_pocket_money numeric(12, 2) not null default 0 check (cost_pocket_money >= 0),
  cost_national_exams numeric(12, 2) not null default 0 check (cost_national_exams >= 0),
  cost_food numeric(12, 2) not null default 0 check (cost_food >= 0),
  cost_care numeric(12, 2) not null default 0 check (cost_care >= 0),
  cost_other numeric(12, 2) not null default 0 check (cost_other >= 0),

  -- Backend-calculated totals (total_local shown on UI; USD/EUR hidden on UI)
  total_local numeric(14, 2) not null default 0 check (total_local >= 0),
  total_usd numeric(14, 2) not null default 0 check (total_usd >= 0),
  monthly_usd numeric(14, 2) check (monthly_usd is null or monthly_usd >= 0),
  total_eur numeric(14, 2) not null default 0 check (total_eur >= 0),
  monthly_eur numeric(14, 2) check (monthly_eur is null or monthly_eur >= 0),

  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Optional: cache latest FX rates so Save & Exit works even if API is briefly down
-- create table public.exchange_rates (
--   currency text primary key check (currency in ('VND', 'TZS', 'USD', 'EUR')),
--   rate_to_usd numeric(14, 8) not null check (rate_to_usd > 0),
--   rate_to_eur numeric(14, 8) not null check (rate_to_eur > 0),
--   fetched_at timestamptz not null default now()
-- );

create index sponsorship_students_project_id_idx
  on public.sponsorship_students (project_id);

create index projects_created_by_status_idx
  on public.projects (created_by, status);

create trigger sponsorship_requests_set_updated_at
  before update on public.sponsorship_requests
  for each row execute function public.set_updated_at();

create trigger sponsorship_students_set_updated_at
  before update on public.sponsorship_students
  for each row execute function public.set_updated_at();

alter table public.sponsorship_requests enable row level security;
alter table public.sponsorship_students enable row level security;

revoke all on table
  public.sponsorship_requests,
  public.sponsorship_students
from public, anon, authenticated, service_role;

commit;
```

---

## 7. Reusable Components Planned

| Component                      | Purpose                                                                                                    | Reused By                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `<CurrencySelect />`           | Currency dropdown + `CURRENCY_META` (`label`, `placeholder`, `step`)                                       | `InfrastructureForm`, `SponsorshipForm` |
| `<FormActionBar />`            | **Save & Exit** + **Submit** buttons, `Project Name` guard message, `"Progress Saved"` auto-redirect state | `InfrastructureForm`, `SponsorshipForm` |
| `<DateField compact portal />` | Existing calendar picker with future-only enforcement, adapted for table cells                             | `InfrastructureForm`, `SponsorshipForm` |
| Dashboard Project Cards        | Renders **In Progress** (`Go to Form`) and **Submitted** (`View`) lists with Date & Program                | `/protected` Dashboard                  |

---

## 8. Deferred / Future Tasks

- **CSV / Excel Import** (to be designed once import structure and field naming are confirmed).
- **Email design & delivery** for both Sponsorship and Infrastructure submissions (using `SPONSORSHIP_REVIEWER_EMAIL` env var).
- **Sponsorship Review Form** (after `sponsorship_form` is built).
- **Google-Forms-style Form Builder** for generalizing program-specific fields like `Siblings at Canaan`.
- **Mandatory field confirmation** for final Sponsorship `Submit`.
