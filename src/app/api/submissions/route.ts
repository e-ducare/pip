import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { validateInfrastructureSubmission } from "@/lib/project-validation";
import { isAdminUser } from "@/lib/projects";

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

  const validated = validateInfrastructureSubmission(rawBody);
  if (!validated.ok) {
    return Response.json({ ok: false, error: validated.error }, { status: 400 });
  }

  const submission = validated.data;
  const admin = await isAdminUser(session.user);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const programResult = await client.query<{ id: string; manager_id: string }>(
      `select id, manager_id from public.programs where id = $1`,
      [submission.programId],
    );
    const program = programResult.rows[0];
    if (!program) {
      await client.query("ROLLBACK");
      return Response.json({ ok: false, error: "Selected program was not found." }, { status: 404 });
    }

    if (!admin && program.manager_id !== session.user.id) {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "You are not authorized to submit projects for this program." },
        { status: 403 },
      );
    }

    const projectResult = await client.query<{ id: string }>(
      `insert into public.projects
        (program_id, created_by, project_type, title, location, status, current_round)
       values ($1, $2, $3, $4, $5, 'submitted', 1)
       returning id`,
      [
        submission.programId,
        session.user.id,
        submission.projectType,
        submission.title,
        submission.location,
      ],
    );
    const projectId = projectResult.rows[0].id;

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

    for (let index = 0; index < submission.beneficiaries.length; index += 1) {
      const person = submission.beneficiaries[index];
      await client.query(
        `insert into public.beneficiaries
          (project_id, name, additional_info, family_members, age, sort_order)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          projectId,
          person.name,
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
    return Response.json({ ok: true, projectId }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Failed to save infrastructure submission:", error);
    return Response.json({ ok: false, error: "Could not save submission." }, { status: 500 });
  } finally {
    client.release();
  }
}
