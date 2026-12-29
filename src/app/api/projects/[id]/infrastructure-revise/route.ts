import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import {
  isUuid,
  validateRevisionDraft,
  validateRevisionPayload,
  type InfrastructureScalarFieldKey,
  type ReviewFieldKey,
} from "@/lib/project-validation";

export const runtime = "nodejs";

const INFRASTRUCTURE_COLUMN_MAP: Record<InfrastructureScalarFieldKey, string> = {
  situation: "situation",
  risk: "risk",
  goal: "goal",
  mission: "mission_adherence",
  change: "change",
  sustainability: "sustainability",
  fundsNeededBy: "funds_needed_by",
  additionalInfo: "additional_info",
};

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
    if (project.project_type !== "infrastructure") {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "This project is not an infrastructure request." },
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

    const requestedItemsResult = await client.query<{ field_key: ReviewFieldKey }>(
      `select pri.field_key
       from public.project_reviews pr
       join public.infrastructure_review_items pri on pri.review_id = pr.id
       where pr.project_id = $1
         and pr.round_number = (
           select max(round_number)
           from public.project_reviews
           where project_id = $1
         )
         and pri.status = 'changes_requested'`,
      [projectId],
    );

    const allowedKeys = new Set<ReviewFieldKey>(
      requestedItemsResult.rows.map((row) => row.field_key),
    );
    if (allowedKeys.size === 0) {
      await client.query("ROLLBACK");
      return Response.json(
        { ok: false, error: "No sections were flagged for revision." },
        { status: 409 },
      );
    }

    const isSaveAndExit =
      typeof rawBody === "object" &&
      rawBody !== null &&
      !Array.isArray(rawBody) &&
      (rawBody as Record<string, unknown>).action === "save_and_exit";

    const validated = isSaveAndExit
      ? validateRevisionDraft(rawBody, allowedKeys)
      : validateRevisionPayload(rawBody, allowedKeys);
    if (!validated.ok) {
      await client.query("ROLLBACK");
      return Response.json({ ok: false, error: validated.error }, { status: 400 });
    }

    const { infrastructureFields, beneficiaries, costs } = validated.data;

    const scalarEntries = Object.entries(infrastructureFields) as [
      InfrastructureScalarFieldKey,
      string,
    ][];
    if (scalarEntries.length > 0) {
      const setClauses = scalarEntries.map(
        ([key], index) => `${INFRASTRUCTURE_COLUMN_MAP[key]} = $${index + 1}`,
      );
      const values = scalarEntries.map(([, value]) => value);
      await client.query(
        `update public.infrastructure_requests
         set ${setClauses.join(", ")}
         where project_id = $${values.length + 1}`,
        [...values, projectId],
      );
    }

    if (allowedKeys.has("beneficiaries") && beneficiaries) {
      await client.query(`delete from public.beneficiaries where project_id = $1`, [projectId]);
      for (let index = 0; index < beneficiaries.length; index += 1) {
        const person = beneficiaries[index];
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
    }

    if (allowedKeys.has("costs") && costs) {
      await client.query(`delete from public.project_costs where project_id = $1`, [projectId]);
      for (let index = 0; index < costs.length; index += 1) {
        const cost = costs[index];
        await client.query(
          `insert into public.project_costs
            (project_id, description, amount, category, sort_order)
           values ($1, $2, $3, $4, $5)`,
          [projectId, cost.description, cost.amount, cost.category, index],
        );
      }
    }

    if (isSaveAndExit) {
      await client.query(
        `update public.projects
         set updated_at = now()
         where id = $1`,
        [projectId],
      );
      await client.query("COMMIT");
      return Response.json({
        ok: true,
        projectId,
        currentRound: project.current_round,
        status: project.status,
      });
    }

    const updatedProjectResult = await client.query<{
      current_round: number;
      status: string;
    }>(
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
    console.error("Failed to save project revision:", error);
    return Response.json({ ok: false, error: "Could not save revision." }, { status: 500 });
  } finally {
    client.release();
  }
}
