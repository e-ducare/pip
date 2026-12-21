import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import {
  isUuid,
  validateSponsorshipReviewDraft,
  validateSponsorshipReviewSubmission,
  type SponsorshipHeaderFieldKey,
} from "@/lib/project-validation";
import { isAdminUser } from "@/lib/projects";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to submit a review." }, { status: 401 });
  }

  const admin = await isAdminUser(session.user);
  if (!admin) {
    return Response.json(
      { ok: false, error: "Only administrators can review project submissions." },
      { status: 403 },
    );
  }

  const { id: projectId } = await context.params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid review payload." }, { status: 400 });
  }

  const isSaveAndExit =
    typeof rawBody === "object" &&
    rawBody !== null &&
    !Array.isArray(rawBody) &&
    (rawBody as Record<string, unknown>).action === "save_and_exit";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const projectResult = await client.query<{
      id: string;
      project_type: string;
      status: string;
      current_round: number;
    }>(
      `select id, project_type, status, current_round
       from public.projects
       where id = $1
       for update`,
      [projectId],
    );
    const project = projectResult.rows[0];
    if (!project) {
      await client.query("ROLLBACK");
      return Response.json({ ok: false, error: "Project not found." }, { status: 404 });
    }
    if (project.project_type !== "sponsorship") {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "This project is not a sponsorship request." },
        { status: 400 },
      );
    }
    if (project.status !== "submitted") {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "This project is not currently awaiting review." },
        { status: 409 },
      );
    }

    const studentsResult = await client.query<{ id: string }>(
      `select id
       from public.sponsorship_students
       where project_id = $1
       order by sort_order asc, id asc`,
      [projectId],
    );
    const studentIds = studentsResult.rows.map((row) => row.id);

    const priorLockedHeaderKeys = new Set<SponsorshipHeaderFieldKey>();
    const priorLockedStudentIds = new Set<string>();

    if (project.current_round > 1) {
      const priorApproved = await client.query<{
        field_key: SponsorshipHeaderFieldKey | null;
        student_id: string | null;
      }>(
        `select sri.field_key, sri.student_id
         from public.project_reviews pr
         join public.sponsorship_review_items sri on sri.review_id = pr.id
         where pr.project_id = $1
           and pr.round_number = $2
           and sri.status = 'approved'`,
        [projectId, project.current_round - 1],
      );
      for (const row of priorApproved.rows) {
        if (row.field_key) priorLockedHeaderKeys.add(row.field_key);
        if (row.student_id) priorLockedStudentIds.add(row.student_id);
      }
    }

    const validated = isSaveAndExit
      ? validateSponsorshipReviewDraft(
          rawBody,
          studentIds,
          priorLockedHeaderKeys,
          priorLockedStudentIds,
        )
      : validateSponsorshipReviewSubmission(
          rawBody,
          studentIds,
          priorLockedHeaderKeys,
          priorLockedStudentIds,
        );

    if (!validated.ok) {
      await client.query("ROLLBACK");
      return Response.json({ ok: false, error: validated.error }, { status: 400 });
    }

    const { headerItems, studentItems, outcome } = validated.data;

    const reviewResult = await client.query<{ id: string }>(
      `insert into public.project_reviews
        (project_id, round_number, reviewed_by, outcome, date_sent)
       values ($1, $2, $3, $4, case when $4 = 'in_progress' then null else now() end)
       on conflict (project_id, round_number) do update
       set reviewed_by = excluded.reviewed_by,
           outcome = excluded.outcome,
           date_sent = excluded.date_sent
       returning id`,
      [projectId, project.current_round, session.user.id, outcome],
    );
    const reviewId = reviewResult.rows[0].id;

    // Replace items for this round cleanly (partial unique indexes don't conflict-match identically across nullable columns)
    await client.query(`delete from public.sponsorship_review_items where review_id = $1`, [
      reviewId,
    ]);

    for (const item of headerItems) {
      await client.query(
        `insert into public.sponsorship_review_items
          (review_id, field_key, student_id, status, feedback, is_locked)
         values ($1, $2, null, $3, $4, $5)`,
        [reviewId, item.fieldKey, item.status, item.feedback, item.isLocked],
      );
    }

    for (const item of studentItems) {
      await client.query(
        `insert into public.sponsorship_review_items
          (review_id, field_key, student_id, status, feedback, is_locked)
         values ($1, null, $2, $3, $4, $5)`,
        [reviewId, item.studentId, item.status, item.feedback, item.isLocked],
      );
    }

    if (!isSaveAndExit) {
      await client.query(
        `update public.projects
         set status = $1,
             updated_at = now()
         where id = $2`,
        [outcome, projectId],
      );
    } else {
      await client.query(
        `update public.projects
         set updated_at = now()
         where id = $1`,
        [projectId],
      );
    }

    await client.query("COMMIT");
    return Response.json({
      ok: true,
      reviewId,
      roundNumber: project.current_round,
      outcome,
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Failed to save sponsorship review:", error);
    return Response.json({ ok: false, error: "Could not save review." }, { status: 500 });
  } finally {
    client.release();
  }
}
