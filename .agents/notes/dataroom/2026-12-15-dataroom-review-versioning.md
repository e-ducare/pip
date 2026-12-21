# Implementation Plan: Dataroom File Review, Versioning & Re-submission

## Goal Description

Implement the end-to-end **Dataroom Review, Versioning, Email Notification, and Re-submission** workflow for PIP projects, aligned with the PostgreSQL `public.projects` schema ([20261210104500_projects_and_reviews.sql](file:///c:/Users/Zephan/Downloads/React%20Form/pip/supabase/migrations/20261210104500_projects_and_reviews.sql)) and the role-aware + preview route architecture used by `/protected/projects/[id]`:

1. **Role-Aware Dataroom Route (`/protected/projects/[id]/dataroom`)**:
   - Server Component that validates `isUuid(id)`, loads the project from `public.projects`, enforces project access control, and automatically renders either the **Applicant Upload/Re-submission view** or the **Board/Reviewer Checklist view** based on the signed-in user's role.
   - `/protected/projects/[id]/upload` redirects cleanly to `/protected/projects/[id]/dataroom` for backwards compatibility with existing links.
   - Standalone **UI Preview routes** (`/protected/projects/[id]/dataroom-applicant` and `/protected/projects/[id]/dataroom-reviewer`) mirror `feedback-applicant` and `feedback-reviewer`, allowing anyone to test the UI with any arbitrary ID (e.g. `/protected/projects/2342423/dataroom-applicant`) without needing a real DB UUID.
2. **In-App Review Checklist (`DataroomReviewerView`)**: Board/reviewers inspect files via Google Drive links (`webViewLink`) and record per-file **Approve** (`✓`) or **Reject** (`✕`) decisions in PIP, with a **mandatory text explanation** on every rejection and an optional way to request missing additional files.
3. **Versioned Google Drive Subfolders**: Round 1 uploads go to `Documentation/` inside the project folder; Round 2+ re-uploads and additional files go to a per-round subfolder (`{projectLabel}-v2`, `{projectLabel}-v3`, ...) inside `Documentation/` to preserve a chronological audit trail.
4. **Applicant Re-submission & Additional Files (`DataroomApplicantView`)**:
   - Previously approved files remain **locked**.
   - Rejected files show the reviewer's explanation (`ReviewerNote`) and dedicated replacement upload slots.
   - During a review cycle (`needs_revision`), a text box below the dropzone titled **"If any additional files, apart from those specified for changes, were added explain why"** lets the applicant explain any extra files uploaded (without validation blocking additional uploads).
   - Once **approved**, the upload and submit controls are **permanently disabled/locked**.
5. **Automated Email Notifications (Resend)**: Automated emails sent on initial submission (to `dataroom_reviewer@e-ducare.org`), rejection with per-file feedback + link to `/protected/projects/[id]/dataroom` (to applicant from `public.projects.created_by`), re-upload submission (to `dataroom_reviewer@e-ducare.org`), and final approval (to applicant).

---

## User Review Required

> [!IMPORTANT]
> **Access Control & Keeping Both Live + Testing Preview Routes:**
>
> - **Both sets of routes are kept:**
>   1. **Live DB-backed routes** (`/protected/projects/[id]/dataroom` + `/protected/projects/[id]/upload` redirect & `/api/projects/[id]/dataroom/*`): Enforce `isUuid(projectId)`, verify the project exists in `public.projects`, and enforce project access control:
>      - **Applicant / Upload / Submit:** project owner (`projects.created_by`), assigned program manager (`programs.manager_id`), or admin (`isAdminUser`).
>      - **Reviewer (`POST /dataroom/review`):** unified with [projects.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/projects.ts) via `isAdminUser(session.user)` **or** `@e-ducare.org` / configured `DATAROOM_REVIEWER_EMAIL` (with a clean swap to `board` / `admin` DB roles once `#20`/`#21` lands).
>   2. **Standalone UI testing / preview routes** (`/protected/projects/[id]/dataroom-applicant` and `/protected/projects/[id]/dataroom-reviewer`): Kept alongside the live routes (mirroring `feedback-applicant` and `feedback-reviewer`) so you can inspect and test the Dataroom UI anytime using any arbitrary ID (e.g. `2342423`) without creating a real DB project.

### How to Use the Testing / Preview Routes

> Start the dev server (`pnpm dev` inside `pip/`) and sign in (routes under `/protected` still require a signed-in session). Replace `2342423` with **any** arbitrary text/number (`demo-1`, `test`, `2342423`, etc.) — no real database UUID is needed on the preview routes.

| Purpose                                | URL (local dev)                                                       | Requires Real Project UUID?              | Notes                                                                                                                                                                                                               |
| -------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Test Applicant UI**                  | `http://localhost:3000/protected/projects/2342423/dataroom-applicant` | No (any ID works)                        | Shows the **UI Preview** bar to switch between `Draft (Round 1)`, `In review`, `Needs revision (Round 2)`, and `Approved · Locked`, plus `Simulate Drive upload` and simulated email payloads.                      |
| **Test Reviewer UI**                   | `http://localhost:3000/protected/projects/2342423/dataroom-reviewer`  | No (any ID works)                        | Shows the **UI Preview · Sample data** bar to switch between `Round 1 review`, `Round 2 re-upload review`, and `Approved · Locked`, test `✓` / `✕` decisions, mandatory rejection notes, and missing-file requests. |
| **Live Dataroom (DB + Drive + Email)** | `http://localhost:3000/protected/projects/<project-uuid>/dataroom`    | **Yes** (from `/protected/projects/new`) | Auto-renders Applicant or Reviewer view based on the signed-in user's role. Non-UUIDs like `2342423` return `404`.                                                                                                  |
| **Legacy Upload Alias**                | `http://localhost:3000/protected/projects/<project-uuid>/upload`      | **Yes**                                  | Redirects to `/protected/projects/<project-uuid>/dataroom`.                                                                                                                                                         |

- **Switching between Applicant & Reviewer during UI testing:** Use the **`Reviewer view →`** / **`Applicant view →`** pill in the top-right header of either preview route to jump straight between `/dataroom-applicant` and `/dataroom-reviewer` with the same test ID.
- **Testing simulated vs. real uploads in Applicant preview:** Keep **Simulate Drive upload** checked in the green preview bar to walk through the full upload → re-upload → submit flow locally without touching Google Drive or Postgres.

> [!NOTE]
> **Excess / Wrong Files Without Replacement:**
> When a reviewer clicks Reject (`✕`), the default behavior requires the applicant to upload a replacement file in the next round before **Submit re-upload** unlocks. If a file was purely _excess/not needed_ and does not need a replacement, the rejection form includes a **"Replacement file required"** checkbox (checked by default) so unchecking it allows the applicant to submit without uploading a dummy file.

> [!NOTE]
> **Google Drive Folder Naming with UUID Project IDs:**
> Because `public.projects.id` is now a UUID, Drive lookup remains keyed on `appProperties: { pipProjectId: project.id }` (stable even if a folder is renamed), while the human-readable folder name uses `project.referenceCode ?? project.title` (sanitized, falling back to `Project ${project.id.slice(0, 8)}`). Round 1 files land in `Documentation/`; Round 2+ files land in `Documentation/{folderLabel}-v2/`, `-v3/`, etc.

---

## Route & Component Architecture

Mirrors the existing `/protected/projects/[id]` feedback loop layout:

```text
src/app/protected/projects/[id]/
├── _shared/
│   └── review-ui.tsx                    # REUSE: StatusBadge, ReviewerNote
├── _components/
│   └── dataroom-ui.tsx                  # REUSE & UPDATE: DataroomHeader, DataroomStatusPill, AuditTrailCard, EmailNotificationNotice, icons
├── dataroom/
│   └── page.tsx                         # [MODIFY] Real Server Component: auth + UUID + DB load + role dispatch
├── dataroom-applicant/
│   ├── dataroom-applicant-view.tsx      # [NEW] Reusable Applicant UI (live API mode + previewMode)
│   └── page.tsx                         # [NEW] Standalone UI Preview route (works with any ID, e.g. 2342423)
├── dataroom-reviewer/
│   ├── dataroom-reviewer-view.tsx       # [NEW] Reusable Reviewer UI (live API mode + previewMode)
│   └── page.tsx                         # [NEW] Standalone UI Preview route (works with any ID, e.g. 2342423)
├── upload/
│   └── page.tsx                         # [MODIFY] Redirects to /protected/projects/[id]/dataroom
└── page.tsx                             # [MODIFY] Add navigation link to /protected/projects/[id]/dataroom
```

```mermaid
stateDiagram-v2
    [*] --> draft: First upload / open dataroom
    draft --> in_review: Applicant clicks "Submit for review"\n(Email -> dataroom_reviewer@e-ducare.org)
    in_review --> approved: Reviewer approves all files\n(Email -> Applicant; Lock uploads)
    in_review --> needs_revision: Reviewer rejects >= 1 file or requests missing doc\n(Email -> Applicant with reasons + link;\ncurrent_round += 1; approved files locked)
    needs_revision --> in_review: Applicant uploads fixes to {project}-vN\n+ clicks "Submit re-upload"\n(Email -> dataroom_reviewer@e-ducare.org)
    approved --> [*]
```

---

## Proposed Changes

### 1. Database Schema & Persistence (`supabase/migrations/`)

#### [NEW] `pip/supabase/migrations/20261215120000_dataroom_reviews.sql`

Timestamped **after** [20261210104500_projects_and_reviews.sql](file:///c:/Users/Zephan/Downloads/React%20Form/pip/supabase/migrations/20261210104500_projects_and_reviews.sql) so foreign keys to `public.projects(id)` apply cleanly. Wrapped in `begin; ... commit;`, reusing `public.set_updated_at()`, with explicit FK indexes and the repo's RLS pattern (`enable row level security` + `revoke all ... from public, anon, authenticated, service_role`):

```sql
begin;

create table public.project_datarooms (
  project_id uuid primary key references public.projects (id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'needs_revision', 'approved')),
  current_round integer not null default 1 check (current_round >= 1),
  drive_project_folder_id text,
  drive_docs_folder_id text,
  drive_round_folders jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  submitted_by text references public."user" ("id"),
  reviewed_at timestamptz,
  reviewed_by text references public."user" ("id"),
  reviewer_general_note text,
  applicant_additional_files_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.dataroom_file_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.project_datarooms (project_id) on delete cascade,
  round integer not null check (round >= 1),
  title text not null check (length(btrim(title)) > 0),
  reason text not null check (length(btrim(reason)) > 0),
  status text not null default 'open' check (status in ('open', 'fulfilled')),
  created_by text references public."user" ("id"),
  created_at timestamptz not null default now()
);

create table public.dataroom_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.project_datarooms (project_id) on delete cascade,
  round integer not null check (round >= 1),
  drive_file_id text not null,
  drive_folder_id text not null,
  drive_web_view_link text,
  file_name text not null check (length(btrim(file_name)) > 0),
  mime_type text not null,
  file_size bigint not null check (file_size > 0),
  replaces_file_id uuid references public.dataroom_files (id) on delete set null,
  fulfills_request_id uuid references public.dataroom_file_requests (id) on delete set null,
  superseded_by uuid references public.dataroom_files (id) on delete set null,
  uploaded_by text references public."user" ("id"),
  uploaded_at timestamptz not null default now(),
  review_status text not null default 'pending'
    check (review_status in ('pending', 'approved', 'rejected')),
  review_note text,
  replacement_required boolean not null default true,
  locked_approved boolean not null default false,
  reviewed_by text references public."user" ("id"),
  reviewed_at timestamptz,
  unique (project_id, drive_file_id),
  check (review_status <> 'rejected' or length(btrim(coalesce(review_note, ''))) > 0),
  check (not locked_approved or review_status = 'approved')
);

create table public.dataroom_audit_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.project_datarooms (project_id) on delete cascade,
  round integer not null check (round >= 1),
  event_type text not null,
  actor_id text references public."user" ("id"),
  summary text not null,
  detail text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Explicit indexes for foreign keys and lookups
create index dataroom_files_project_round_idx on public.dataroom_files (project_id, round);
create index dataroom_files_replaces_idx on public.dataroom_files (replaces_file_id);
create index dataroom_files_fulfills_idx on public.dataroom_files (fulfills_request_id);
create index dataroom_files_superseded_by_idx on public.dataroom_files (superseded_by);
create index dataroom_file_requests_project_status_idx on public.dataroom_file_requests (project_id, status);
create index dataroom_audit_events_project_created_idx on public.dataroom_audit_events (project_id, created_at desc);

-- Automatic updated_at trigger (reuses function from 20261210104500_projects_and_reviews.sql)
create trigger project_datarooms_set_updated_at
  before update on public.project_datarooms
  for each row execute function public.set_updated_at();

-- Row Level Security with zero browser-facing policies
alter table public.project_datarooms enable row level security;
alter table public.dataroom_file_requests enable row level security;
alter table public.dataroom_files enable row level security;
alter table public.dataroom_audit_events enable row level security;

revoke all on table
  public.project_datarooms,
  public.dataroom_file_requests,
  public.dataroom_files,
  public.dataroom_audit_events
from public, anon, authenticated, service_role;

commit;
```

---

### 2. Google Drive Integration (`src/lib/google-drive.ts`)

#### [MODIFY] [google-drive.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/google-drive.ts)

- Add `escapeDriveQueryValue(value)` (escaping `\` and `'`) and `sanitizeDriveFolderName(name)` (replacing `/` and control characters, trimming length).
- Extract a reusable `findOrCreateSubfolder({ name, parentId, appProperties })` helper that queries **strictly** by `parentId` + **every** key/value in `appProperties` (never by `name`), with all interpolated values passed through `escapeDriveQueryValue`.
- Extend `findOrCreateProjectFolder(projectId, displayName?)`:
  - Still matches by `appProperties: { pipProjectId: projectId }` so renamed folders are always found.
  - Uses sanitized `displayName` (e.g., `referenceCode ?? title`) when creating a new folder, falling back to `Project ${projectId.slice(0, 8)}`.
- Add `findOrCreateDocumentationFolder(projectId, displayName?, existingProjectFolderId?)`:
  - Finds/creates `Documentation` inside the project folder with `appProperties: { pipProjectId: projectId, pipFolderRole: "documentation" }`.
- Add `findOrCreateRoundFolder(projectId, round, displayName?, cachedFolders?)`:
  - Reuses cached `drive_project_folder_id` / `drive_docs_folder_id` / `drive_round_folders[round]` when already persisted in Postgres so subsequent upload batches skip Drive search calls.
  - When `round <= 1`: returns `{ projectFolderId, docsFolderId, folderId: docsFolderId, folderName: "Documentation" }`.
  - When `round >= 2`: finds/creates `${folderLabel}-v${round}` inside `Documentation/` with `appProperties: { pipProjectId: projectId, pipRound: String(round) }`.
- Update `startResumableUpload`:
  - Request `fields=id,name,webViewLink` instead of `fields=id,name` so Google Drive's resumable upload completion response returns `webViewLink` directly to the browser without an extra round-trip.
- Add `getDriveFileMetadata(fileId)` fallback helper (`files.get?fields=id,name,webViewLink&supportsAllDrives=true`) in case `webViewLink` needs to be resolved server-side.

---

### 3. Email Notifications (`src/lib/dataroom-email.ts` & `.env.example`)

#### [NEW] `pip/src/lib/dataroom-email.ts`

Reuse the existing `Resend` + `after(...)` pattern from [auth-email.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/auth-email.ts) (using `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `BETTER_AUTH_URL`, plus `DATAROOM_REVIEWER_EMAIL` defaulting to `"dataroom_reviewer@e-ducare.org"`):

1. `sendDataroomSubmittedEmail({ projectTitle, projectReference, projectId, round, fileCount, isResubmission, additionalFilesNote, dataroomUrl, driveFolderUrl })`
   - Recipient: `process.env.DATAROOM_REVIEWER_EMAIL || "dataroom_reviewer@e-ducare.org"`.
   - Subject: `[PIP] ${projectReference}: ${isResubmission ? `Re-uploaded files ready for review (Round ${round})` : "Dataroom submitted for review"}`.
   - Body: Project title, file count, applicant's additional-files explanation (if provided), Drive folder link, and direct link to `/protected/projects/${projectId}/dataroom`.
2. `sendDataroomRejectedEmail({ to, projectTitle, projectReference, projectId, round, rejectedFiles, requestedFiles, generalNote, dataroomUrl })`
   - Recipient: Applicant email from `public.projects.created_by` joined with `public."user"` (via `getProjectWithDetails` in [projects.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/projects.ts)).
   - Subject: `[PIP] ${projectReference}: Action required — Document re-submission (Round ${round})`.
   - Body: Bullet list of each rejected file + its mandatory explanation, any requested additional missing files, general note, and direct link to `/protected/projects/${projectId}/dataroom`.
3. `sendDataroomApprovedEmail({ to, projectTitle, projectReference, projectId, round, dataroomUrl })`
   - Recipient: Applicant email from `public.projects.created_by`.
   - Subject: `[PIP] ${projectReference}: Dataroom approved`.
   - Body: Confirmation that all documents passed review and the Dataroom is now locked.

#### [MODIFY] [.env.example](file:///c:/Users/Zephan/Downloads/React%20Form/pip/.env.example)

- Document optional `DATAROOM_REVIEWER_EMAIL="dataroom_reviewer@e-ducare.org"`.

---

### 4. Shared Dataroom Logic, Server Data Access & API Routes

#### [NEW] `pip/src/lib/dataroom.ts` (client-safe single source of truth)

Consolidate types and pure helpers currently in [dataroom-types.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/_components/dataroom-types.ts) (so client components, server loaders, API routes, and unit tests all import from one place; remove or re-export from `dataroom-types.ts`):

- `DataroomStatus`, `FileReviewStatus`, `DataroomFileRecord`, `DataroomFileRequest`, `DataroomAuditEvent`, `DataroomStatePayload`, `FileReviewDecision`, `AdditionalFileRequestDraft`.
- `getUnresolvedTargets(files, fileRequests, currentRound)`
- `canApplicantSubmitDataroom(status, files, fileRequests, currentRound)`
- `getActiveReviewFiles(files, currentRound)` & `isFileSuperseded(file, allFiles)`: excludes files superseded via `replacesFileId` or `supersededBy`, AND excludes prior-round dismissed excess files (`file.round < currentRound && file.reviewStatus === "rejected" && !file.replacementRequired`).
- `canReviewerSubmitReview(activeFiles, decisions, newRequests)`
- `isReviewerEmail(email, configuredReviewerEmail?)`: checks `email.toLowerCase().endsWith("@e-ducare.org")` or matches `DATAROOM_REVIEWER_EMAIL`.
- `formatDriveFolderLabel(projectLabel, round)` & `formatBytes(bytes)`

#### [NEW] `pip/src/lib/dataroom-server.ts` (`import "server-only"`)

- `isDataroomReviewer(user)`: returns `true` if `await isAdminUser(user)` (from [projects.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/projects.ts)) **or** `isReviewerEmail(user.email, process.env.DATAROOM_REVIEWER_EMAIL)`.
- `canAccessProjectDataroom(user, project)`: checks `isOwner` (`user.id === project.createdBy`), `isProgramManager` (`user.id === project.programManagerId`), or `isDataroomReviewer(user)`.
- `canUploadToProjectDataroom(user, project)`: checks `isOwner`, `isProgramManager`, or `isAdminUser(user)`.
- `getDataroomState(projectId)`: loads `project_datarooms` (or returns default `draft` round 1 state if no row yet), `dataroom_files` (ordered by `round asc, uploaded_at asc`), `dataroom_file_requests`, and `dataroom_audit_events` (joined with `public."user"` for actor display name).

#### [MODIFY] [uploads/route.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/api/projects/[id]/uploads/route.ts)

- Validate `isUuid(projectId)` using [project-validation.ts](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/lib/project-validation.ts); load project via `getProjectWithDetails(projectId)` (404 if missing) and verify `canUploadToProjectDataroom(session.user, project)` (403 if unauthorized).
- Check `project_datarooms.status`:
  - `approved` → `403` (`"This project's Dataroom is approved and locked."`).
  - `in_review` → `409` (`"This project's Dataroom is currently under review."`).
- Ensure `project_datarooms` row exists (`INSERT ... ON CONFLICT DO NOTHING`).
- Resolve the target Drive folder safely without duplicate-folder races:
  - Fast path: if `drive_docs_folder_id` (Round 1) or `drive_round_folders[String(currentRound)]` (Round 2+) is already stored on `project_datarooms`, reuse it directly without querying Drive.
  - Cold start: acquire a transaction-scoped per-project advisory lock (`SELECT pg_advisory_xact_lock(hashtext($1))`), re-read `project_datarooms`, call `findOrCreateRoundFolder(projectId, currentRound, projectLabel, cachedFolders)` if still missing, and persist `drive_project_folder_id`, `drive_docs_folder_id`, and `drive_round_folders` before committing.
- Return `{ ok: true, uploadUrls, folderId, round: currentRound }`.

#### [NEW] `pip/src/app/api/projects/[id]/dataroom/route.ts`

- `GET`: Validates `isUuid(projectId)`, verifies project exists + `canAccessProjectDataroom`, and returns `{ ok: true, dataroom, canReview, canUpload }`.

#### [NEW] `pip/src/app/api/projects/[id]/dataroom/files/route.ts`

- `POST`: Validates `isUuid(projectId)` + `canUploadToProjectDataroom`. Rejects if `status` is `in_review` or `approved`.
- Registers newly Drive-uploaded files in `dataroom_files` (`driveFileId`, `driveFolderId`, `driveWebViewLink` with `getDriveFileMetadata` fallback if missing, `fileName`, normalized `mimeType || "application/octet-stream"`, `fileSize`, optional `replacesFileId`, optional `fulfillsRequestId`), marks any earlier pending same-round upload for the same `replacesFileId` or `fulfillsRequestId` slot with `superseded_by = newFile.id` so repeated replacements never create duplicate active files, marks matching `dataroom_file_requests.status = 'fulfilled'`, and logs `files_uploaded` in `dataroom_audit_events`.

#### [NEW] `pip/src/app/api/projects/[id]/dataroom/submit/route.ts`

- `POST`: Validates `isUuid(projectId)` + `canUploadToProjectDataroom`. Accepts `{ additionalFilesNote?: string }`.
- Runs inside a DB transaction (`BEGIN` ... `COMMIT`) with `SELECT ... FOR UPDATE` on `project_datarooms`:
  - Verifies `canApplicantSubmitDataroom(...)`.
  - Updates `project_datarooms`: `status = 'in_review'`, `submitted_at = now()`, `submitted_by = session.user.id`, `applicant_additional_files_note = additionalFilesNote?.trim() || null`.
  - Appends `submitted_for_review` (round 1) or `resubmitted_for_review` (round 2+) to `dataroom_audit_events`.
- Fires `sendDataroomSubmittedEmail(...)`.

#### [NEW] `pip/src/app/api/projects/[id]/dataroom/review/route.ts`

- `POST`: Validates `isUuid(projectId)` and authorizes via `isDataroomReviewer(session.user)`.
- Accepts `{ decisions: Array<{ fileId: string; status: "approved" | "rejected"; reviewNote?: string; replacementRequired?: boolean }>, newFileRequests?: Array<{ title: string; reason: string }>, generalNote?: string }`.
- Validates `canReviewerSubmitReview(...)` (returns `400` if any rejection lacks a mandatory explanation or any file is still pending).
- Runs inside a DB transaction (`SELECT ... FOR UPDATE` on `project_datarooms`, checking `status === 'in_review'`):
  - Updates each active `dataroom_files` row (`review_status`, `review_note`, `replacement_required`, `reviewed_by`, `reviewed_at`) and sets `locked_approved = true` on `approved` files.
  - Inserts any `newFileRequests` for `current_round`.
  - **All approved & 0 `newFileRequests`**: sets `status = 'approved'`, logs `review_approved`, fires `sendDataroomApprovedEmail(...)`.
  - **Any rejected or `newFileRequests.length > 0`**: sets `status = 'needs_revision'`, `current_round = current_round + 1`, logs `review_rejected`, fires `sendDataroomRejectedEmail(...)`.

---

### 5. Reusable UI Components & Pages

#### Reuse existing shared components

- Reuse and extend `StatusBadge` + reuse `ReviewerNote` from [review-ui.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/_shared/review-ui.tsx) in both Dataroom views instead of duplicating status pill and feedback callout markup:
  - Keep `export type BadgeStatus = ReviewStatus | "updated" | "locked"` unchanged for project feedback views.
  - Add `export type DataroomBadgeStatus = "replacement_required" | "rejected_optional" | "required_missing"` in `review-ui.tsx` and gate `StatusBadge` with a discriminated union prop:
    ```ts
    type StatusBadgeProps =
      | { scope?: "review"; status: BadgeStatus }
      | { scope: "dataroom"; status: BadgeStatus | DataroomBadgeStatus };
    ```
  - Existing feedback callers (`<StatusBadge status="approved" />`) stay untouched and cannot pass Dataroom-only statuses; Dataroom views pass `<StatusBadge scope="dataroom" status="replacement_required" />` (or `"rejected_optional"`, `"required_missing"`, `"locked"`, `"updated"`).
- Reuse and update [dataroom-ui.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/_components/dataroom-ui.tsx):
  - Update `DataroomHeader` so its view-switcher link works cleanly in both modes:
    - In `previewMode`: links between `/protected/projects/${projectId}/dataroom-applicant` and `/protected/projects/${projectId}/dataroom-reviewer` (fixing the currently broken `/review` link).
    - In live mode: links back to `/protected/projects/${projectId}` (Project Overview / Feedback) and shows a role switch only if the user is an admin who can view both modes.
  - Keep `DataroomStatusPill`, `AuditTrailCard`, `EmailNotificationNotice` (previewMode only), `FileDocIcon`, and `CheckMarkIcon`.

#### [NEW] `pip/src/app/protected/projects/[id]/dataroom-applicant/dataroom-applicant-view.tsx`

Refactored from the existing [upload/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/upload/page.tsx):

- Accepts `{ projectId: string; projectMeta?: { title: string; reference: string }; initialData?: DataroomStatePayload; previewMode?: boolean }`.
- **When `previewMode` is true**: renders the existing stage switcher (`Draft`, `In review`, `Needs revision`, `Approved · Locked`), `Simulate Drive upload` toggle, and `EmailNotificationNotice` using `createSampleDataroomState`.
- **When `previewMode` is false (live mode)**:
  - Hydrates from `initialData` passed by the Server Component (no client loading waterfall).
  - Updates `uploadToDrive(...)` to parse the JSON `{ id, name, webViewLink }` from Drive's `PUT` completion response and register each uploaded file via `POST /api/projects/${projectId}/dataroom/files` (including `replacesFileId` / `fulfillsRequestId`).
  - Calls `POST /api/projects/${projectId}/dataroom/submit` with `{ additionalFilesNote }` and refreshes state from the server response.
  - Reuses `StatusBadge` and `ReviewerNote` from `../_shared/review-ui` for locked/updated/rejected badges and per-file reviewer feedback.

#### [NEW] `pip/src/app/protected/projects/[id]/dataroom-reviewer/dataroom-reviewer-view.tsx`

Refactored from the existing [dataroom/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/dataroom/page.tsx):

- Accepts `{ projectId: string; projectMeta?: { title: string; reference: string }; initialData?: DataroomStatePayload; previewMode?: boolean }`.
- **When `previewMode` is true**: renders the existing preset switcher (`Round 1 review`, `Round 2 re-upload review`, `Approved · Locked`) and `EmailNotificationNotice`.
- **When `previewMode` is false (live mode)**:
  - Hydrates from `initialData` passed by the Server Component.
  - Submits decisions, `newFileRequests`, and `generalNote` to `POST /api/projects/${projectId}/dataroom/review` and updates UI state from the persisted response.
  - Reuses `StatusBadge` from `../_shared/review-ui` for `Approved · Locked` rows.

#### [NEW] `pip/src/app/protected/projects/[id]/dataroom-applicant/page.tsx`

- Lightweight preview route (mirroring [feedback-applicant/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/feedback-applicant/page.tsx)) that renders `<DataroomApplicantView projectId={id} previewMode />`. Works with any ID (e.g. `2342423`).

#### [NEW] `pip/src/app/protected/projects/[id]/dataroom-reviewer/page.tsx`

- Lightweight preview route (mirroring [feedback-reviewer/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/feedback-reviewer/page.tsx)) that renders `<DataroomReviewerView projectId={id} previewMode />`. Works with any ID (e.g. `2342423`).

#### [MODIFY] [dataroom/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/dataroom/page.tsx)

Convert to a Server Component mirroring [projects/[id]/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/page.tsx):

- Checks Better Auth session (`redirect("/auth/login")` if missing).
- Loads `project = await getProjectWithDetails(id)` (`notFound()` if invalid UUID or project not found).
- Checks `canAccessProjectDataroom(session.user, project)` (renders the same access-restricted card if unauthorized).
- Loads `initialData = await getDataroomState(project.id)`.
- Renders `<DataroomReviewerView ... />` for reviewers/admins (unless `?view=applicant` is passed by an admin/owner) and `<DataroomApplicantView ... />` for applicants / program managers.

#### [MODIFY] [upload/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/upload/page.tsx)

- Replace with a lightweight Server Component that calls `redirect(\`/protected/projects/${id}/dataroom\`)`so any existing`/upload` bookmarks or links land on the live Dataroom seamlessly.

#### [MODIFY] [projects/[id]/page.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/page.tsx)

- Add a clear navigation link/button to `/protected/projects/${project.id}/dataroom` so applicants and reviewers can jump directly between the project request feedback view and the project's Dataroom.

---

## Potential Errors

Known edge cases and pitfalls identified during plan review, with the exact fixes to apply during implementation:

### 1. Infinite rejection loop for "excess files" (`replacementRequired = false`)

- **Error:** Currently `getActiveReviewFiles(files)` only hides files that are referenced by another file's `replacesFileId`. When a reviewer rejects an excess/unneeded file in Round 1 and unchecks **"Replacement file required"** (`replacementRequired = false`), the applicant rightly uploads no replacement in Round 2. In Round 2 review, that old rejected file still appears in `getActiveReviewFiles` with `reviewStatus: "rejected"`, forcing the reviewer to either wrongly approve it or reject the dataroom again in an infinite loop.
- **Solution to implement:**
  - Change signature to `getActiveReviewFiles(files, currentRound)` in `src/lib/dataroom.ts`.
  - Exclude any file where `file.round < currentRound && file.reviewStatus === "rejected" && !file.replacementRequired` (it remains preserved in `dataroom_files` and the audit trail as a dismissed excess file, but never re-enters future review checklists).
  - Add unit test coverage in `tests/unit/dataroom.test.ts` verifying Round 1 excess-file rejection allows Round 2 approval with no replacement uploaded.

### 2. Uploading a replacement twice creates duplicate active files

- **Error:** In `DataroomApplicantView`, clicking **"Replace again"** on a rejected file (or **"Upload new file"** on a requested missing document) after already uploading a replacement in the same round creates a second file pointing to the same `replaces_file_id` (or `fulfills_request_id`). Because neither replacement points to the other, both show up as active rows in the reviewer checklist.
- **Solution to implement:**
  - Add a nullable `superseded_by uuid references public.dataroom_files (id) on delete set null` column (with index) to `public.dataroom_files`.
  - Inside `POST /api/projects/[id]/dataroom/files` (within a DB transaction), after inserting the new file row, update any prior `pending` file in the same `(project_id, round)` with the same `replaces_file_id` (or `fulfills_request_id`) and `superseded_by IS NULL` to set `superseded_by = newFile.id`. Mirror the same update in client preview state.
  - Update `isFileSuperseded(file, allFiles)` in `src/lib/dataroom.ts` to return `Boolean(file.supersededBy) || allFiles.some((other) => other.replacesFileId === file.id)` so only the latest replacement is active while preserving full Drive/DB history and keeping `replaces_file_id` pointing to the original rejected file.
  - Update the applicant UI's slot lookup to select the non-superseded current-round file for each rejected file / request slot.

### 3. Google Drive folder query failures & duplicate folder race conditions

- **Error:**
  1. `project.title` can contain characters like single quotes (`Children's Home`) or slashes (`/`). Interpolating raw names into a Drive `q` filter triggers `400 Invalid Value`, and omitting any `appProperties` key from a subfolder search can match the wrong folder.
  2. Parallel upload batches (e.g., uploading more than `MAX_FILES_PER_REQUEST` files or two rapid clicks on Round 1 / Round 2) can race inside `findOrCreateRoundFolder`, creating duplicate Drive folders (`Project ...`, `Documentation`, or `-v2`) and splitting a single round's files across multiple folders.
  3. Parsing `uploadToDrive` XHR `responseText` without defensive handling can throw on non-JSON edge responses, and Windows browsers often send `file.type === ""` for `.xlsx`/`.csv`.
- **Solution to implement:**
  1. **Query safety & name sanitization (`src/lib/google-drive.ts`):** Add `escapeDriveQueryValue` (escaping `\` and `'`) and `sanitizeDriveFolderName` (replacing `/` and control chars). Make `findOrCreateSubfolder` query strictly by `parentId` + **every** entry in `appProperties` (never matching by `name`).
  2. **Folder ID caching + Postgres advisory lock (`project_datarooms` + `POST /uploads`):** Store `drive_project_folder_id`, `drive_docs_folder_id`, and `drive_round_folders jsonb not null default '{}'::jsonb` on `project_datarooms`. In `POST /api/projects/[id]/uploads`, take a fast path whenever the current round's folder ID is already cached; on cold start, wrap folder creation + DB update in a transaction holding `pg_advisory_xact_lock(hashtext(project_id::text))` so concurrent requests serialize, the first creates & caches the folder ID, and the second reuses it.
  3. **Defensive upload registration:** Add `UNIQUE (project_id, drive_file_id)` on `dataroom_files` to make retries idempotent, parse Drive `PUT` JSON defensively with `getDriveFileMetadata(driveFileId)` server-side fallback, and normalize empty `mimeType` to `"application/octet-stream"`.

### 4. TypeScript mismatch with `StatusBadge` in `_shared/review-ui.tsx`

- **Error:** [review-ui.tsx](file:///c:/Users/Zephan/Downloads/React%20Form/pip/src/app/protected/projects/[id]/_shared/review-ui.tsx) currently restricts `StatusBadge` to `BadgeStatus = ReviewStatus | "updated" | "locked"`. Dataroom views also need `"replacement_required"` (`Replacement required`), `"rejected_optional"` (`Rejected · Optional`), and `"required_missing"` (`Required`), which would fail type-checking or leak Dataroom-only statuses into the project feedback form if added directly to `BadgeStatus`.
- **Solution to implement:**
  - Keep `export type BadgeStatus = ReviewStatus | "updated" | "locked"` untouched for project feedback views (`feedback-applicant`, `feedback-reviewer`, `SectionHeading`).
  - Add `export type DataroomBadgeStatus = "replacement_required" | "rejected_optional" | "required_missing"` in `_shared/review-ui.tsx` with their matching labels and styling inside `badgeLabel` / `badgeClasses`.
  - Type `StatusBadge` with a discriminated union:
    ```ts
    type StatusBadgeProps =
      | { scope?: "review"; status: BadgeStatus }
      | { scope: "dataroom"; status: BadgeStatus | DataroomBadgeStatus };
    ```
  - This guarantees at compile time that Dataroom-only statuses can **only** be used when `scope="dataroom"` is explicitly specified, while keeping all existing feedback-form usages unchanged and strongly typed.

---

## Verification Plan

### Automated Tests

Run inside `pip/`:

1. **Unit tests (`pnpm test`)**:
   - Add `tests/unit/dataroom.test.ts` testing:
     - `canApplicantSubmitDataroom` across `draft`, `in_review`, `needs_revision`, and `approved` (including replacement-required vs optional-replacement rejections, open file requests, and additional-files explanation optionality).
     - `getActiveReviewFiles` excluding dismissed excess files (`replacementRequired = false` from prior rounds) and `supersededBy` duplicate same-round replacements so Round 2 approval succeeds cleanly without an infinite rejection loop.
     - `canReviewerSubmitReview` enforcing mandatory rejection explanation text on every rejected file and disallowing pending files.
     - `isReviewerEmail` domain/configured-email check.
   - Add `tests/unit/google-drive.test.ts` (mocking `fetch`) verifying `escapeDriveQueryValue` / `sanitizeDriveFolderName`, `findOrCreateRoundFolder` targeting `Documentation` for Round 1 and `${folderLabel}-v2` for Round 2 (and reusing cached folder IDs), and `startResumableUpload` requesting `webViewLink`.
2. **Typegen & Lint (`pnpm lint`)**:
   - `vinext typegen && oxlint --type-aware --type-check` — verify 0 errors.
3. **Format check (`.\node_modules\.bin\oxfmt --check`)** on all created/modified files.
4. **Build check (`pnpm build`)**:
   - Required by `AGENTS.md` because new routes (`/api/projects/[id]/dataroom/*`, `/protected/projects/[id]/dataroom-applicant`, `/protected/projects/[id]/dataroom-reviewer`) are added.

### Manual Verification

1. **UI Preview Check (Any Arbitrary ID)**:
   - Visit `/protected/projects/2342423/dataroom-applicant` and `/protected/projects/2342423/dataroom-reviewer`.
   - Verify both render all stage presets (`Draft`, `In review`, `Needs revision`, `Approved · Locked`, `Round 1`, `Round 2`) and that the header switcher toggles between them cleanly without hitting the DB.
2. **Apply Migration & Create Real Project**:
   - Apply `20261215120000_dataroom_reviews.sql` to Supabase and create a project via `/protected/projects/new` to obtain a real project UUID `<uuid>`.
   - Verify `/protected/projects/2342423/dataroom` returns `404` and an unauthorized user receives the access-restricted view on `/protected/projects/<uuid>/dataroom`.
3. **Round 1 Upload & Submit**:
   - Open `/protected/projects/<uuid>/dataroom` as the applicant, upload 2 files, verify they land in Google Drive `{projectLabel}/Documentation/` and persist in `dataroom_files`, then click **Submit for review**.
   - Verify status becomes `in_review`, upload controls lock, and Resend sends the notification email to `dataroom_reviewer@e-ducare.org` (or configured test inbox).
4. **Review Dataroom (Rejection Flow)**:
   - Open `/protected/projects/<uuid>/dataroom` as an admin/reviewer, click a filename to verify it opens in Google Drive via `webViewLink`.
   - Click `✓` on File 1 and `✕` on File 2 -> confirm the mandatory explanation box appears and submit stays blocked until text is entered.
   - Submit rejection -> verify applicant receives the rejection email with File 2's reason and link to `/protected/projects/<uuid>/dataroom`.
5. **Round 2 Re-submission & Additional Files**:
   - Re-open `/protected/projects/<uuid>/dataroom` as the applicant: verify File 1 shows `Approved · Locked`, File 2 shows the `ReviewerNote` + replacement slot, and the `"If any additional files, apart from those specified for changes, were added explain why"` box appears below the dropzone.
   - Upload replacement for File 2 and 1 extra supporting file -> verify both land in `{projectLabel}/Documentation/{projectLabel}-v2/`.
   - Click **Submit re-upload for review** -> verify Board notification email fires with the additional-files explanation.
6. **Final Approval & Permanent Lock**:
   - Open `/protected/projects/<uuid>/dataroom` as the reviewer: verify File 1 is `Approved · Locked`, approve the v2 replacement and the extra file, and submit.
   - Verify applicant receives approval email and `/protected/projects/<uuid>/dataroom` permanently disables all upload and submit controls.
