# Implementation Plan: Sponsorship Review Pages

> [!NOTE]
> Finalized and implemented on **2026-12-21**. Incorporates all review decisions:
>
> - Renamed `public.project_review_items` → **`public.infrastructure_review_items`**
> - Added dedicated **`public.sponsorship_review_items`** (header fields + per-student rows)
> - **`Currency`** is fixed after initial form submission (no Approve/Reject controls; editable only while `in_progress`)
> - Approved rows/fields remain permanently **`Approved · Locked`** across rounds
> - Applicants can **edit or delete** rejected student rows during revision (cannot add new replacement rows)
> - Reviewer uses expandable compact student cards (with bulk **`Approve all`** / **`Reject all`**); Applicant uses wide table with **inline rejection feedback row immediately below each rejected student row**
> - Notification emails remain deferred to a later phase

---

## Database Schema Changes

Applied to Supabase in [20261221170000_sponsorship_reviews.sql](file:///c:/Users/Zephan/Downloads/React%20Form/pip/supabase/migrations/20261221170000_sponsorship_reviews.sql):

1. **`public.infrastructure_review_items`** (renamed from `public.project_review_items`):
   - Preserves all FKs, checks, unique constraint, RLS, and renamed index `infrastructure_review_items_review_id_idx`.
2. **`public.sponsorship_review_items`** (new):
   - `review_id` → `public.project_reviews(id)` (`ON DELETE CASCADE`)
   - `field_key` (`'title' | 'location' | 'projectDurationMonths'`) — mutually exclusive with `student_id`
   - `student_id` → `public.sponsorship_students(id)` (`ON DELETE CASCADE`) — mutually exclusive with `field_key`
   - `status` (`'pending' | 'approved' | 'changes_requested'`), `feedback` (non-empty when `changes_requested`), `is_locked` (`true` only when `approved`)
   - Partial unique indexes for `(review_id, field_key)` and `(review_id, student_id)`
   - RLS enabled, revoked from `public`, `anon`, `authenticated`, `service_role`.

### Why `sponsorship_students.id` Must Be Preserved During Revision

Each student row has a stable UUID (`id`). Review rows in `public.sponsorship_review_items` point to that exact `student_id`. If revision deleted and re-inserted all student rows, Postgres would assign new UUIDs and `ON DELETE CASCADE` would wipe out all saved review history (`Approved · Locked` and rejection comments). Instead, `PATCH /api/projects/[id]/sponsorship-revise` updates only flagged rows **in place** and deletes only explicitly removed rejected rows.

---

## Components, API Routes & Pages

- **Shared UI**: [review-ui.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/%5Bid%5D/_shared/review-ui.tsx) exports `ReviewTools` and `BulkReviewToolbar` (reused by both Infrastructure and Sponsorship reviewers).
- **Validation**: [project-validation.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/project-validation.ts) adds `SPONSORSHIP_HEADER_FIELD_KEYS`, `validateSponsorshipReviewSubmission`, `validateSponsorshipReviewDraft`, and `validateSponsorshipRevision`.
- **Queries**: [projects.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/projects.ts) reads `infrastructure_review_items` for infrastructure projects and `sponsorship_review_items` (`sponsorshipHeaderItems` / `sponsorshipStudentItems`) for sponsorship projects.
- **API routes**:
  - [sponsorship-review/route.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/api/projects/%5Bid%5D/sponsorship-review/route.ts) — `POST` supporting `action: "save_and_exit" | "submit"`.
  - [sponsorship-revise/route.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/api/projects/%5Bid%5D/sponsorship-revise/route.ts) — `PATCH` supporting `action: "save_and_exit" | "submit"`, in-place row updates, deleting rejected rows only, and server-side total recalculation using the project's locked FX rate.
- **Reviewer view & preview**:
  - [sponsorship-review-data.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/%5Bid%5D/feedback-sponsorship-reviewer/sponsorship-review-data.ts)
  - [sponsorship-reviewer-view.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/%5Bid%5D/feedback-sponsorship-reviewer/sponsorship-reviewer-view.tsx)
  - [feedback-sponsorship-reviewer/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/%5Bid%5D/feedback-sponsorship-reviewer/page.tsx)
- **Applicant view & preview**:
  - [sponsorship-revision-view.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/%5Bid%5D/feedback-sponsorship-applicant/sponsorship-revision-view.tsx)
  - [feedback-sponsorship-applicant/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/%5Bid%5D/feedback-sponsorship-applicant/page.tsx)
- **Live project routing**: [projects/[id]/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/%5Bid%5D/page.tsx) dispatches sponsorship projects to `SponsorshipForm` (`in_progress`), `SponsorshipRevisionView` (owner + `needs_revision`), `SponsorshipReviewerView` (admin + `submitted`), or `SponsorshipReadOnlyView` (read-only; Dataroom shown only when `approved`).

---

## Deferred / Manual Follow-ups

- End-to-end live DB test (to be run manually).
- Notification emails for review & revision rounds.
