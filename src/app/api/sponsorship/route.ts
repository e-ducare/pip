import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getExchangeRates } from "@/lib/exchange-rates";
import {
  calculateSponsorshipTotals,
  isUuid,
  validateSponsorshipSubmission,
} from "@/lib/project-validation";
import { isAdminUser, isProgramManagerUser } from "@/lib/roles";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to continue." }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid submission data." }, { status: 400 });
  }

  const bodyRecord =
    typeof rawBody === "object" && rawBody !== null && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : null;

  const isSaveAndExit = bodyRecord?.action === "save_and_exit";
  const targetStatus = isSaveAndExit ? "in_progress" : "submitted";

  const rawProjectId = typeof bodyRecord?.projectId === "string" ? bodyRecord.projectId.trim() : "";
  const existingProjectId = rawProjectId ? rawProjectId : null;

  if (existingProjectId && !isUuid(existingProjectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  const validated = validateSponsorshipSubmission(rawBody, targetStatus);
  if (!validated.ok) {
    return Response.json({ ok: false, error: validated.error }, { status: 400 });
  }

  const submission = validated.data;
  const admin = isAdminUser(session.user);
  const isProgramManager = isProgramManagerUser(session.user);

  // Fetch latest FX rates (force fresh fetch on final submit, cached 24h on Save & Exit).
  const fx = await getExchangeRates(submission.currency, { forceRefresh: !isSaveAndExit });
  const totals = calculateSponsorshipTotals(
    submission.students,
    { rateToUsd: fx.rateToUsd, rateToEur: fx.rateToEur },
    submission.projectDurationMonths,
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const programResult = await client.query<{ id: string; is_manager: boolean }>(
      `select p.id,
         exists (
           select 1 from public.program_managers pm
           where pm.program_id = p.id and pm.user_id = $2
         ) as is_manager
       from public.programs p
       where p.id = $1`,
      [submission.programId, session.user.id],
    );
    const program = programResult.rows[0];
    if (!program) {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "Selected program was not found." },
        { status: 404 },
      );
    }

    if (!admin && !(isProgramManager && program.is_manager)) {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "You are not authorized to submit projects for this program." },
        { status: 403 },
      );
    }

    let projectId: string;

    if (existingProjectId) {
      const existingResult = await client.query<{
        id: string;
        created_by: string;
        status: string;
        project_type: string;
      }>(
        `select id, created_by, status, project_type
         from public.projects
         where id = $1`,
        [existingProjectId],
      );
      const existing = existingResult.rows[0];
      if (!existing) {
        await client.query("ROLLBACK");
        return Response.json({ ok: false, error: "Project not found." }, { status: 404 });
      }
      if (existing.project_type !== "sponsorship") {
        await client.query("ROLLBACK");
        return Response.json(
          { ok: false, error: "This project is not a sponsorship form." },
          { status: 400 },
        );
      }
      if (
        !admin &&
        existing.created_by !== session.user.id &&
        !(isProgramManager && program.is_manager)
      ) {
        await client.query("ROLLBACK");
        return Response.json(
          { ok: false, error: "You do not have permission to edit this project." },
          { status: 403 },
        );
      }
      if (existing.status !== "in_progress") {
        await client.query("ROLLBACK");
        return Response.json(
          { ok: false, error: "Only in-progress forms can be edited here." },
          { status: 409 },
        );
      }

      projectId = existing.id;

      await client.query(
        `update public.projects
         set program_id = $1,
             title = $2,
             location = $3,
             currency = $4,
             status = $5,
             submitted_at = case when $5 = 'submitted' then coalesce(submitted_at, now()) else submitted_at end
         where id = $6`,
        [
          submission.programId,
          submission.title,
          submission.location,
          submission.currency,
          targetStatus,
          projectId,
        ],
      );
    } else {
      // Prevent creating duplicate in_progress sponsorship forms for the same user & program.
      const dupResult = await client.query<{ id: string }>(
        `select id
         from public.projects
         where created_by = $1
           and program_id = $2
           and project_type = 'sponsorship'
           and status = 'in_progress'
         limit 1`,
        [session.user.id, submission.programId],
      );
      if (dupResult.rows[0]) {
        await client.query("ROLLBACK");
        return Response.json(
          {
            ok: false,
            error: "You already have a sponsorship form in progress for this program.",
            existingProjectId: dupResult.rows[0].id,
          },
          { status: 409 },
        );
      }

      const projectResult = await client.query<{ id: string }>(
        `insert into public.projects
          (program_id, created_by, project_type, title, location, currency, status, current_round, submitted_at)
         values ($1, $2, 'sponsorship', $3, $4, $5, $6, 1, case when $6 = 'submitted' then now() else null end)
         returning id`,
        [
          submission.programId,
          session.user.id,
          submission.title,
          submission.location,
          submission.currency,
          targetStatus,
        ],
      );
      projectId = projectResult.rows[0].id;
    }

    await client.query(
      `insert into public.sponsorship_requests
        (project_id, project_duration_months,
         situation, risk, goal, mission_adherence, change, sustainability,
         fx_rate_to_usd, fx_rate_to_eur, fx_rate_locked_at,
         total_local, total_usd, monthly_usd, total_eur, monthly_eur)
       values ($1, $2,
               $3, $4, $5, $6, $7, $8,
               $9, $10, case when $16 = 'submitted' then now() else null end,
               $11, $12, $13, $14, $15)
       on conflict (project_id) do update
       set project_duration_months = excluded.project_duration_months,
           situation = excluded.situation,
           risk = excluded.risk,
           goal = excluded.goal,
           mission_adherence = excluded.mission_adherence,
           change = excluded.change,
           sustainability = excluded.sustainability,
           fx_rate_to_usd = excluded.fx_rate_to_usd,
           fx_rate_to_eur = excluded.fx_rate_to_eur,
           fx_rate_locked_at = case
             when $16 = 'submitted' then coalesce(public.sponsorship_requests.fx_rate_locked_at, now())
             else public.sponsorship_requests.fx_rate_locked_at
           end,
           total_local = excluded.total_local,
           total_usd = excluded.total_usd,
           monthly_usd = excluded.monthly_usd,
           total_eur = excluded.total_eur,
           monthly_eur = excluded.monthly_eur`,
      [
        projectId,
        submission.projectDurationMonths,
        submission.situation,
        submission.risk,
        submission.goal,
        submission.mission,
        submission.change,
        submission.sustainability,
        fx.rateToUsd,
        fx.rateToEur,
        totals.totalLocal,
        totals.totalUsd,
        totals.monthlyUsd,
        totals.totalEur,
        totals.monthlyEur,
        targetStatus,
      ],
    );

    await client.query(`delete from public.sponsorship_students where project_id = $1`, [
      projectId,
    ]);

    for (let index = 0; index < submission.students.length; index += 1) {
      const student = submission.students[index];
      const rowTotals = totals.perStudent[index];
      await client.query(
        `insert into public.sponsorship_students
          (project_id, firstname, surname, school_name, age, grade, next_grade_date,
           siblings_total, siblings_at_canaan, is_boarding,
           cost_school_fee, cost_uniform_clothes, cost_girls_needs, cost_health_insurance,
           cost_stationary_books, cost_transportation, cost_pocket_money, cost_national_exams,
           cost_food, cost_care, cost_other,
           total_local, total_usd, monthly_usd, total_eur, monthly_eur, sort_order)
         values ($1, $2, $3, $4, $5, $6, $7,
                 $8, $9, $10,
                 $11, $12, $13, $14,
                 $15, $16, $17, $18,
                 $19, $20, $21,
                 $22, $23, $24, $25, $26, $27)`,
        [
          projectId,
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
          rowTotals.totalLocal,
          rowTotals.totalUsd,
          rowTotals.monthlyUsd,
          rowTotals.totalEur,
          rowTotals.monthlyEur,
          index,
        ],
      );
    }

    await client.query("COMMIT");
    return Response.json(
      {
        ok: true,
        projectId,
        status: targetStatus,
        // Note: email notification for sponsorship submissions is deferred to a future iteration.
      },
      { status: existingProjectId ? 200 : 201 },
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Failed to save sponsorship submission:", error);
    return Response.json(
      { ok: false, error: "Could not save your sponsorship form. Please try again." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
