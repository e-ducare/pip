# UI/UX Plan: Applicant Feedback Revision Page (`feedback-applicant`)

## Goal Description

Finalize the **UI/UX** of the Applicant Revision Page in [feedback-applicant/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-applicant/page.tsx) (and align the locked-approved behavior in [feedback-reviewer/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-reviewer/page.tsx)) using local demo data and the E-ducare color palette.

> [!NOTE]
> **Database & API Layer Deferred:** Per your feedback, no database migrations, Supabase tables, or API routes (`/api/submissions`, `/api/projects/[id]/...`) will be modified in this phase. All interactions stay in local React state until the database schema is finalized.

---

## Manager Check Reminders (Future Backend Phase)

> [!WARNING]
> **Items to confirm with your manager before wiring the backend:**
>
> 1. **Approved-section locking** Confirm whether sections approved in 1st review should remain permanently locked from both applicant edits and reviewer re-marking in later review rounds.
> 2. **Reviewer role check:** Currently assuming `admin` role for reviewers; confirm whether `Board` and `Legal & Finance Director` (per [AGENTS.md](file:///c:/Users/Zephan/Downloads/React%20Form/pip/AGENTS.md#L35)) should be the authorized reviewer roles in production.

---

## Agreed Design Decisions

1. **UI/UX focus only** — polish the revision experience on `/protected/projects/new/feedback-applicant` using mock data from [feedback-data.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-reviewer/feedback-data.ts) and [revision-data.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-applicant/revision-data.ts), structured as reusable components ready for future `[id]` route integration.
2. **Strict Resubmit gating (E-ducare palette)** — **Resubmit for review** stays greyish (`bg-grey-mid text-body`) and disabled until **every** field/section marked `Changes requested` has been edited and is valid; once all requested sections are addressed, it turns E-ducare green (`bg-grass text-gallifrey`).
3. **Locked approved sections** — Approved sections stay strictly read-only for the applicant and locked against re-marking for the reviewer.

---

## Proposed UI/UX Changes

### 1. Applicant Revision Page UX (`feedback-applicant`)

#### [MODIFY] [page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-applicant/page.tsx)

1. **Quick-Jump Progress Summary Card**
   - Keep the project metadata header (`Needs revision`, `Review round 1`, submission date).
   - Add a **"Sections to update" checklist** inside the summary card with clickable anchor links for each flagged key (`situation`, `beneficiaries`, `costs`, `fundsNeededBy`, etc.) that smooth-scroll to the section and show live progress (e.g., `2 of 4 sections updated`) with a check/pending indicator per item.

2. **Three Distinct Field States (E-ducare Palette)**
   - **Approved / No changes requested**: Locked (`readOnly` / `disabled`), `border-grey-mid bg-grey-light`, green pill (`border-grass/25 bg-cucumber text-grass-dark` — `"Approved · Locked"`).
   - **Changes requested (not yet edited)**: Red-tinted highlight (`border-red-300 bg-red-50`) + `ReviewerNote` callout above the field + `"Changes requested"` badge.
   - **Changes requested (edited by applicant)**: Keep the `ReviewerNote` visible for reference, transition the input/table border to E-ducare green (`border-grass bg-gallifrey`) and update the badge to `"Updated"` (`border-grass/25 bg-cucumber text-grass-dark`) so the applicant clearly sees what they have already addressed.

3. **Dirty Tracking Across Narrative, Date, and Table Sections**
   - Compute per-section `isEdited` state by comparing current values against the initial snapshot:
     - **Narrative / Additional info**: `current.trim() !== initial.trim()` and non-empty (when required).
     - **Funds needed by**: `fundsNeededBy !== initialSubmission.fundsNeededBy` and non-empty.
     - **Beneficiaries & Projected costs tables**: compare normalized row arrays (trimmed fields, ignoring transient UI `id`s on newly added/edited rows) against `initialBeneficiaries` / `initialCosts`, and verify all rows in flagged tables have required fields filled and at least 1 row.
   - **Resubmit button state**:

     ```tsx
     const allRequestedEdited = requestedKeys.every((key) => sectionEdited[key]);
     ```

     - While `!allRequestedEdited`: disabled, styled with E-ducare grey (`bg-grey-mid text-body hover:bg-grey-mid disabled:opacity-100`), plus a short helper label (e.g., `"Update all 4 requested sections to resubmit"`).
     - Once `allRequestedEdited`: enabled, styled with E-ducare green (`bg-grass text-gallifrey hover:bg-grass-mid`).

4. **Confirmation View on Resubmit**
   - Submitting displays a clean confirmation state (matching the confirmation pattern in [infrastructure-form.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/infrastructure-form.tsx#L174-L200)) showing the project has been resubmitted for review, with a `"Back to demo"` button to reset local state and test again.

---

### 2. Shared Review UI Primitives (Keep Reviewer & Applicant Consistent)

#### [NEW] `pip/src/app/protected/projects/new/_shared/review-ui.tsx`

Extract shared, presentation-only UI helpers used by both `feedback-applicant` and `feedback-reviewer`:

- `StatusBadge`: supports `"approved"`, `"changes_requested"`, `"pending"`, and `"updated"`.
- `ReviewerNote`: unified feedback callout box.
- `SectionHeading`: unified `01` / `02` header with badge.

---

### 3. Reviewer Page Alignment (`feedback-reviewer`)

#### [MODIFY] [page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/new/feedback-reviewer/page.tsx)

- Support locking previously approved sections (`lockedApproved` / `ReviewTools` locked state): when a section is marked as previously approved in an earlier round, disable/hide the `Approve` / `Request changes` toggle buttons and display `"Approved · Locked (prior round)"` so reviewers cannot un-approve or re-mark already-approved sections.
- Reuse shared `StatusBadge` and `SectionHeading` from `_shared/review-ui.tsx`.

---

## Verification Plan

### Automated Checks

Run inside `pip/`:

1. `npm run lint` (`vinext typegen && oxlint --type-aware --type-check`) — verify 0 TypeScript/lint errors.
2. `npm test` (`vitest run`) — verify existing tests continue passing (plus unit tests if we extract pure dirty-comparison helpers).
3. `.\node_modules\.bin\oxfmt --check` on modified files.

### Manual Verification

1. Open `/protected/projects/new/feedback-applicant`:
   - Confirm approved sections (`risk`, `goal`, `mission`, `change`, `sustainability`, `additionalInfo`) are read-only and cannot be edited.
   - Confirm **Resubmit for review** starts greyish (`bg-grey-mid text-body`) and disabled.
   - Click quick-jump links in the summary card and verify smooth navigation to each flagged section.
   - Edit `situation`, `beneficiaries` (edit/add/remove row), `costs`, and `fundsNeededBy` one by one:
     - Verify each section transitions visually from `"Changes requested"` (red) to `"Updated"` (green) and the progress counter increments.
     - Revert one edited section back to its original value and verify **Resubmit for review** returns to greyish/disabled.
     - Re-edit all 4 flagged sections and verify **Resubmit for review** turns E-ducare green and submitting shows the confirmation view.
2. Open `/protected/projects/new/feedback-reviewer`:
   - Verify locked-approved sections cannot be re-marked or toggled to `Request changes`.
