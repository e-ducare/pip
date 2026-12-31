import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import {
  isUuid,
  validateInfrastructureDraft,
  validateInfrastructureSubmission,
} from "@/lib/project-validation";
import { isAdminUser, isProgramManagerUser } from "@/lib/roles";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to submit." }, { status: 401 });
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
  const rawProjectId = typeof bodyRecord?.projectId === "string" ? bodyRecord.projectId.trim() : "";
  const existingProjectId = rawProjectId ? rawProjectId : null;

  if (existingProjectId && !isUuid(existingProjectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  const validated = isSaveAndExit
    ? validateInfrastructureDraft(rawBody)
    : validateInfrastructureSubmission(rawBody);

  if (!validated.ok) {
    return Response.json({ ok: false, error: validated.error }, { status: 400 });
  }

  const submission = validated.data;
  const targetStatus = isSaveAndExit ? "in_progress" : "submitted";
  const admin = isAdminUser(session.user);
  const isProgramManager = isProgramManagerUser(session.user);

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
      if (existing.project_type !== "infrastructure") {
        await client.query("ROLLBACK");
        return Response.json(
          { ok: false, error: "This project is not an infrastructure form." },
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

      await client.query(
        `insert into public.infrastructure_requests
          (project_id, situation, risk, goal, mission_adherence, change, sustainability, funds_needed_by, additional_info)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (project_id) do update
         set situation = excluded.situation,
             risk = excluded.risk,
             goal = excluded.goal,
             mission_adherence = excluded.mission_adherence,
             change = excluded.change,
             sustainability = excluded.sustainability,
             funds_needed_by = excluded.funds_needed_by,
             additional_info = excluded.additional_info`,
        [
          projectId,
          submission.situation,
          submission.risk,
          submission.goal,
          submission.mission,
          submission.change,
          submission.sustainability,
          submission.fundsNeededBy,
          submission.additionalInfo,
        ],
      );

      await client.query(`delete from public.beneficiaries where project_id = $1`, [projectId]);
      await client.query(`delete from public.project_costs where project_id = $1`, [projectId]);
    } else {
      // Prevent creating duplicate in_progress infrastructure forms for the same user & program.
      const dupResult = await client.query<{ id: string }>(
        `select id
         from public.projects
         where created_by = $1
           and program_id = $2
           and project_type = 'infrastructure'
           and status = 'in_progress'
         limit 1`,
        [session.user.id, submission.programId],
      );
      if (dupResult.rows[0]) {
        await client.query("ROLLBACK");
        return Response.json(
          {
            ok: false,
            error: "You already have an infrastructure form in progress for this program.",
            existingProjectId: dupResult.rows[0].id,
          },
          { status: 409 },
        );
      }

      const projectResult = await client.query<{ id: string }>(
        `insert into public.projects
          (program_id, created_by, project_type, title, location, currency, status, current_round, submitted_at)
         values ($1, $2, $3, $4, $5, $6, $7, 1, case when $7 = 'submitted' then now() else null end)
         returning id`,
        [
          submission.programId,
          session.user.id,
          submission.projectType,
          submission.title,
          submission.location,
          submission.currency,
          targetStatus,
        ],
      );
      projectId = projectResult.rows[0].id;

      await client.query(
        `insert into public.infrastructure_requests
          (project_id, situation, risk, goal, mission_adherence, change, sustainability, funds_needed_by, additional_info)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          projectId,
          submission.situation,
          submission.risk,
          submission.goal,
          submission.mission,
          submission.change,
          submission.sustainability,
          submission.fundsNeededBy,
          submission.additionalInfo,
        ],
      );
    }

    for (let index = 0; index < submission.beneficiaries.length; index += 1) {
      const person = submission.beneficiaries[index];
      await client.query(
        `insert into public.beneficiaries
          (project_id, firstname, surname, additional_info, family_members, age, sort_order)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          projectId,
          person.firstname,
          person.surname,
          person.additionalInfo,
          person.familyMembers,
          person.age,
          index,
        ],
      );
    }

    for (let index = 0; index < submission.costs.length; index += 1) {
      const cost = submission.costs[index];
      await client.query(
        `insert into public.project_costs
          (project_id, description, amount, category, sort_order)
         values ($1, $2, $3, $4, $5)`,
        [projectId, cost.description, cost.amount, cost.category, index],
      );
    }

    await client.query("COMMIT");
    return Response.json(
      { ok: true, projectId, status: targetStatus },
      { status: existingProjectId ? 200 : 201 },
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Failed to save infrastructure submission:", error);
    return Response.json(
      { ok: false, error: "Could not save your request. Please try again." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
