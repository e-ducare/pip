import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import {
  isUuid,
  validateReviewDraft,
  validateReviewSubmission,
  type ReviewFieldKey,
} from "@/lib/project-validation";
import { isAdminUser } from "@/lib/roles";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to submit a review." }, { status: 401 });
  }

  const admin = isAdminUser(session.user);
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
    if (project.project_type !== "infrastructure") {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "This project is not an infrastructure request." },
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

    const priorLockedKeys = new Set<ReviewFieldKey>();
    if (project.current_round > 1) {
      const priorApprovedResult = await client.query<{ field_key: ReviewFieldKey }>(
        `select pri.field_key
         from public.project_reviews pr
         join public.infrastructure_review_items pri on pri.review_id = pr.id
         where pr.project_id = $1
           and pr.round_number = $2
           and pri.status = 'approved'`,
        [projectId, project.current_round - 1],
      );
      for (const row of priorApprovedResult.rows) {
        priorLockedKeys.add(row.field_key);
      }
    }

    const isSaveAndExit =
      typeof rawBody === "object" &&
      rawBody !== null &&
      !Array.isArray(rawBody) &&
      (rawBody as Record<string, unknown>).action === "save_and_exit";

    const validated = isSaveAndExit
      ? validateReviewDraft(rawBody, priorLockedKeys)
      : validateReviewSubmission(rawBody, priorLockedKeys);
    if (!validated.ok) {
      await client.query("ROLLBACK");
      return Response.json({ ok: false, error: validated.error }, { status: 400 });
    }

    const { items, outcome } = validated.data;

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

    for (const item of items) {
      await client.query(
        `insert into public.infrastructure_review_items
          (review_id, field_key, status, feedback, is_locked)
         values ($1, $2, $3, $4, $5)
         on conflict (review_id, field_key) do update
         set status = excluded.status,
             feedback = excluded.feedback,
             is_locked = excluded.is_locked`,
        [reviewId, item.fieldKey, item.status, item.feedback, item.isLocked],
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
    console.error("Failed to save project review:", error);
    return Response.json({ ok: false, error: "Could not save review." }, { status: 500 });
  } finally {
    client.release();
  }
}
