import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import {
  calculateSponsorshipTotals,
  isUuid,
  validateSponsorshipRevision,
  type SponsorshipHeaderFieldKey,
} from "@/lib/project-validation";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to submit revisions." }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid revision payload." }, { status: 400 });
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
      created_by: string;
      project_type: string;
      status: string;
      current_round: number;
    }>(
      `select id, created_by, project_type, status, current_round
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
    if (session.user.id !== project.created_by) {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "Only the project owner can revise this submission." },
        { status: 403 },
      );
    }
    if (project.status !== "needs_revision") {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "This project is not currently open for revision." },
        { status: 409 },
      );
    }

    const flaggedResult = await client.query<{
      field_key: SponsorshipHeaderFieldKey | null;
      student_id: string | null;
    }>(
      `select sri.field_key, sri.student_id
       from public.project_reviews pr
       join public.sponsorship_review_items sri on sri.review_id = pr.id
       where pr.project_id = $1
         and pr.round_number = (
           select max(round_number)
           from public.project_reviews
           where project_id = $1
         )
         and sri.status = 'changes_requested'`,
      [projectId],
    );

    const allowedHeaderKeys = new Set<SponsorshipHeaderFieldKey>();
    const allowedStudentIds = new Set<string>();
    for (const row of flaggedResult.rows) {
      if (row.field_key) allowedHeaderKeys.add(row.field_key);
      if (row.student_id) allowedStudentIds.add(row.student_id);
    }

    const validated = validateSponsorshipRevision(
      rawBody,
      allowedHeaderKeys,
      allowedStudentIds,
      isSaveAndExit ? "in_progress" : "submitted",
    );
    if (!validated.ok) {
      await client.query("ROLLBACK");
      return Response.json({ ok: false, error: validated.error }, { status: 400 });
    }

    const {
      title,
      location,
      projectDurationMonths,
      situation,
      risk,
      goal,
      mission,
      change,
      sustainability,
      updatedStudents,
      deletedStudentIds,
    } = validated.data;

    // 1. Update only allowed header fields (currency is intentionally fixed after submit)
    if (title !== undefined || location !== undefined) {
      const updates: string[] = [];
      const values: unknown[] = [];
      if (title !== undefined) {
        values.push(title);
        updates.push(`title = $${values.length}`);
      }
      if (location !== undefined) {
        values.push(location);
        updates.push(`location = $${values.length}`);
      }
      values.push(projectId);
      await client.query(
        `update public.projects set ${updates.join(", ")} where id = $${values.length}`,
        values,
      );
    }

    // 2. Delete ONLY rejected student rows requested for removal (preserves approved rows)
    for (const studentId of deletedStudentIds) {
      await client.query(
        `delete from public.sponsorship_students where id = $1 and project_id = $2`,
        [studentId, projectId],
      );
    }

    // 3. Update rejected student rows IN PLACE so IDs and review-history FKs stay intact
    for (const student of updatedStudents) {
      await client.query(
        `update public.sponsorship_students
         set firstname = $1,
             surname = $2,
             school_name = $3,
             age = $4,
             grade = $5,
             next_grade_date = $6,
             siblings_total = $7,
             siblings_at_canaan = $8,
             is_boarding = $9,
             cost_school_fee = $10,
             cost_uniform_clothes = $11,
             cost_girls_needs = $12,
             cost_health_insurance = $13,
             cost_stationary_books = $14,
             cost_transportation = $15,
             cost_pocket_money = $16,
             cost_national_exams = $17,
             cost_food = $18,
             cost_care = $19,
             cost_other = $20
         where id = $21 and project_id = $22`,
        [
          student.firstname,
          student.surname,
          student.schoolName,
          student.age,
          student.grade,
          student.nextGradeDate,
          student.siblingsTotal,
          student.siblingsAtCanaan,
          student.isBoarding,
          student.costSchoolFee,
          student.costUniformClothes,
          student.costGirlsNeeds,
          student.costHealthInsurance,
          student.costStationaryBooks,
          student.costTransportation,
          student.costPocketMoney,
          student.costNationalExams,
          student.costFood,
          student.costCare,
          student.costOther,
          student.id,
          projectId,
        ],
      );
    }

    // 4. Recalculate per-student & project-level totals using the project's locked FX rate
    const reqResult = await client.query<{
      project_duration_months: number | null;
      fx_rate_to_usd: string | null;
      fx_rate_to_eur: string | null;
    }>(
      `select
         project_duration_months,
         fx_rate_to_usd::text as fx_rate_to_usd,
         fx_rate_to_eur::text as fx_rate_to_eur
       from public.sponsorship_requests
       where project_id = $1`,
      [projectId],
    );
    const reqRow = reqResult.rows[0];
    const effectiveDuration =
      projectDurationMonths !== undefined
        ? projectDurationMonths
        : (reqRow?.project_duration_months ?? null);
    const rateToUsd = Number(reqRow?.fx_rate_to_usd ?? 1) || 1;
    const rateToEur = Number(reqRow?.fx_rate_to_eur ?? 1) || 1;

    const allStudentsResult = await client.query<{
      id: string;
      cost_school_fee: string;
      cost_uniform_clothes: string;
      cost_girls_needs: string;
      cost_health_insurance: string;
      cost_stationary_books: string;
      cost_transportation: string;
      cost_pocket_money: string;
      cost_national_exams: string;
      cost_food: string;
      cost_care: string;
      cost_other: string;
    }>(
      `select
         id,
         cost_school_fee::text as cost_school_fee,
         cost_uniform_clothes::text as cost_uniform_clothes,
         cost_girls_needs::text as cost_girls_needs,
         cost_health_insurance::text as cost_health_insurance,
         cost_stationary_books::text as cost_stationary_books,
         cost_transportation::text as cost_transportation,
         cost_pocket_money::text as cost_pocket_money,
         cost_national_exams::text as cost_national_exams,
         cost_food::text as cost_food,
         cost_care::text as cost_care,
         cost_other::text as cost_other
       from public.sponsorship_students
       where project_id = $1
       order by sort_order asc, id asc`,
      [projectId],
    );

    const totals = calculateSponsorshipTotals(
      allStudentsResult.rows.map((r) => ({
        costSchoolFee: r.cost_school_fee,
        costUniformClothes: r.cost_uniform_clothes,
        costGirlsNeeds: r.cost_girls_needs,
        costHealthInsurance: r.cost_health_insurance,
        costStationaryBooks: r.cost_stationary_books,
        costTransportation: r.cost_transportation,
        costPocketMoney: r.cost_pocket_money,
        costNationalExams: r.cost_national_exams,
        costFood: r.cost_food,
        costCare: r.cost_care,
        costOther: r.cost_other,
      })),
      { rateToUsd, rateToEur },
      effectiveDuration,
    );

    for (let index = 0; index < allStudentsResult.rows.length; index += 1) {
      const studentId = allStudentsResult.rows[index].id;
      const rowTotals = totals.perStudent[index];
      await client.query(
        `update public.sponsorship_students
         set total_local = $1,
             total_usd = $2,
             monthly_usd = $3,
             total_eur = $4,
             monthly_eur = $5
         where id = $6 and project_id = $7`,
        [
          rowTotals.totalLocal,
          rowTotals.totalUsd,
          rowTotals.monthlyUsd,
          rowTotals.totalEur,
          rowTotals.monthlyEur,
          studentId,
          projectId,
        ],
      );
    }

    const requestUpdates: string[] = [
      "project_duration_months = $1",
      "total_local = $2",
      "total_usd = $3",
      "monthly_usd = $4",
      "total_eur = $5",
      "monthly_eur = $6",
    ];
    const requestValues: unknown[] = [
      effectiveDuration,
      totals.totalLocal,
      totals.totalUsd,
      totals.monthlyUsd,
      totals.totalEur,
      totals.monthlyEur,
    ];
    const narrativeColumnPairs: Array<[string, string | undefined]> = [
      ["situation", situation],
      ["risk", risk],
      ["goal", goal],
      ["mission_adherence", mission],
      ["change", change],
      ["sustainability", sustainability],
    ];
    for (const [column, value] of narrativeColumnPairs) {
      if (value !== undefined) {
        requestValues.push(value);
        requestUpdates.push(`${column} = $${requestValues.length}`);
      }
    }
    requestValues.push(projectId);

    await client.query(
      `update public.sponsorship_requests
       set ${requestUpdates.join(",\n           ")}
       where project_id = $${requestValues.length}`,
      requestValues,
    );

    if (isSaveAndExit) {
      await client.query(`update public.projects set updated_at = now() where id = $1`, [
        projectId,
      ]);
      await client.query("COMMIT");
      return Response.json({
        ok: true,
        projectId,
        currentRound: project.current_round,
        status: project.status,
      });
    }

    const updatedProjectResult = await client.query<{ current_round: number; status: string }>(
      `update public.projects
       set current_round = current_round + 1,
           status = 'submitted',
           updated_at = now()
       where id = $1
       returning current_round, status`,
      [projectId],
    );
    const updatedProject = updatedProjectResult.rows[0];

    await client.query("COMMIT");
    return Response.json({
      ok: true,
      projectId,
      currentRound: updatedProject.current_round,
      status: updatedProject.status,
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Failed to save sponsorship revision:", error);
    return Response.json({ ok: false, error: "Could not save revision." }, { status: 500 });
  } finally {
    client.release();
  }
}
