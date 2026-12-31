# Approved Project Export (CSV ZIP & Excel)

## Decision

Fully approved Infrastructure and Sponsorship projects display a single **Export File** dropdown button beside the **View** action on `/protected`. Clicking it offers **Export to CSV** (`.zip` archive containing one `.csv` per table) and **Export to Excel** (`.xlsx` multi-sheet workbook). Clicking either option triggers an immediate download via `GET /api/projects/[id]/export?format=csv|xlsx`.

## Chosen approach

- **Hidden until final approval**: both the dashboard query (`listProjectsForDashboard` in `src/lib/projects.ts`) and the export route (`isProjectFullyApproved` in `src/lib/project-export.ts`) verify `status === 'approved'`, latest `project_reviews.outcome === 'approved'`, and item-level approval across all 10 Infrastructure review keys or all 9 Sponsorship header keys plus all current Sponsorship students. Unapproved requests return `409 Conflict`.
- **No review rounds exported**: `buildProjectExportModel` omits `currentRound`, `roundNumber`, `reviewedBy`, `dateSent`, feedback comments, review statuses, and lock flags from every sheet and CSV.
- **Same access control as dashboard**: admins, the assigned Program Manager, and the project creator (`created_by`) can export projects they can already view on `/protected`.
- **Role-based FX visibility**: `canExportFxTotals(user)` in `src/lib/roles.ts` includes Sponsorship FX rates, lock timestamp, and USD/EUR total and monthly columns only when exported by `admin` or `board`. Exports requested by a `program_manager` (without `admin`/`board`) or plain owner contain local currency columns only.
- **CSV bundle (`.zip`)**: per-table files (`summary.csv`, `beneficiaries.csv`, `costs.csv` for Infrastructure; `summary.csv`, `students.csv` for Sponsorship) serialized with RFC 4180 quoting, UTF-8 BOM (`\uFEFF`) for accented characters in Excel, and formula-injection neutralization for string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r`. Archived with `fflate` (`zipSync`, DEFLATE level 6).
- **Excel workbook (`.xlsx`)**: built with `write-excel-file/universal-single-thread` (pure JS, no Node `fs` or Web Workers, compatible with Cloudflare Workers and `vinext`). Includes styled headers, frozen header rows, wrapped narrative text, column widths, currency formats, and live formulas (`SUM`, `SUMIF`, `COUNTA`, `ROUND`) with pre-computed cached values.
- **UI**: `src/app/protected/_components/export-project-button.tsx` renders one **Export File** button with an accessible menu (`role="menu"`, outside-click and `Escape` dismissal) rendered conditionally in `src/app/protected/page.tsx` only when `item.status === "approved" && item.isFullyApproved`.

## Alternatives not selected

- **Single stacked CSV**: harder to inspect or import separately when Infrastructure has three tables (`Summary`, `Beneficiaries`, `Costs`) and Sponsorship has two (`Summary`, `Students`).
- **Separate CSV and Excel buttons on every row**: adds clutter to dashboard cards compared to a single **Export File** dropdown.
- **`exceljs`**: heavier dependency tree with Node stream assumptions; `write-excel-file/universal-single-thread` already shares `fflate` and runs cleanly in Workers.
- **Admin-only export**: rejected so everyone who can view an approved project on the dashboard can download its finalized data, while FX/USD/EUR fields remain restricted to `admin` and `board`.

## Verification

- `pnpm test`: 11 passed, 2 skipped (88 passed, 18 skipped), including 11 new unit tests in `tests/unit/project-export.test.ts` (approval gating, zero review-round leakage, role-based FX visibility, UTF-8 BOM, formula-injection guard, `.zip` extraction, `.xlsx` multi-sheet validation, filename sanitization) and new `canExportFxTotals` cases in `tests/unit/roles.test.ts`.
- `pnpm lint` (`vinext typegen && oxlint --type-aware --type-check`): 0 errors (1 pre-existing warning in `testdb.cjs`).
- `pnpm build`: RSC, SSR, client, and Cloudflare Workers bundles built cleanly with `λ /api/projects/:id/export`.

## Open items

- Manual verification against live approved Infrastructure and Sponsorship projects in the database: confirm the **Export File** button appears only after final approval, verify `.zip` and `.xlsx` rendering in Excel/LibreOffice/Google Sheets, confirm `program_manager` vs `admin`/`board` Sponsorship FX columns, and verify `409` on unapproved project IDs.
- Dashboard visibility for `board` users who are not assigned as PM or creator remains unchanged; extend `listProjectsForDashboard` and the export route together if `board` should browse all approved projects.
