import "server-only";

import { listUsers } from "@/app/protected/admin/users/data";
import { pool } from "./db";
import {
  isUuid,
  type CostCategory,
  type ProjectStatus,
  type ProjectType,
  type ReviewFieldKey,
  type ReviewOutcome,
  type ReviewStatus,
} from "./project-validation";

export type ProgramOption = {
  id: string;
  name: string;
};

export type ProjectBeneficiaryRecord = {
  id: string;
  name: string;
  info: string;
  familyMembers: string;
  age: string;
};

export type ProjectCostRecord = {
  id: string;
  description: string;
  amount: string;
  category: CostCategory;
};

export type ProjectReviewItemRecord = {
  id: string;
  fieldKey: ReviewFieldKey;
  status: ReviewStatus;
  feedback: string;
  isLocked: boolean;
};

export type ProjectReviewRecord = {
  id: string;
  roundNumber: number;
  reviewedBy: string | null;
  outcome: ReviewOutcome;
  dateSent: string | null;
  createdAt: string;
  items: ProjectReviewItemRecord[];
};

export type ProjectDetail = {
  id: string;
  programId: string;
  programName: string;
  programManagerId: string;
  createdBy: string;
  applicantName: string;
  applicantEmail: string;
  projectType: ProjectType;
  title: string;
  referenceCode: string | null;
  location: string;
  status: ProjectStatus;
  currentRound: number;
  createdAt: string;
  updatedAt: string;
  infrastructure: {
    situation: string;
    risk: string;
    goal: string;
    mission: string;
    change: string;
    sustainability: string;
    fundsNeededBy: string;
    additionalInfo: string;
  } | null;
  beneficiaries: ProjectBeneficiaryRecord[];
  costs: ProjectCostRecord[];
  latestReview: ProjectReviewRecord | null;
};

type SessionUserLike = {
  id: string;
  email: string;
  role?: string | null;
};

export async function isAdminUser(user: SessionUserLike): Promise<boolean> {
  if (typeof user.role === "string") {
    const roles = user.role
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean);
    if (roles.includes("admin")) return true;
  }

  const email = user.email.trim().toLowerCase();
  const users = await listUsers();
  const match = users.find((candidate) => candidate.email.trim().toLowerCase() === email);
  return Boolean(match?.roles.includes("admin"));
}

export async function listProgramsForUser(user: SessionUserLike): Promise<ProgramOption[]> {
  const admin = await isAdminUser(user);
  const client = await pool.connect();
  try {
    const query = admin
      ? {
          text: `select id, name from public.programs order by name asc`,
          values: [] as string[],
        }
      : {
          text: `select id, name from public.programs where manager_id = $1 order by name asc`,
          values: [user.id],
        };

    const { rows } = await client.query<{ id: string; name: string }>(query.text, query.values);
    return rows;
  } finally {
    client.release();
  }
}

export async function getProjectWithDetails(projectId: string): Promise<ProjectDetail | null> {
  if (!isUuid(projectId)) return null;

  const client = await pool.connect();
  try {
    const projectResult = await client.query<{
      id: string;
      program_id: string;
      program_name: string;
      program_manager_id: string;
      created_by: string;
      applicant_name: string;
      applicant_email: string;
      project_type: ProjectType;
      title: string;
      reference_code: string | null;
      location: string;
      status: ProjectStatus;
      current_round: number;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `select
         p.id,
         p.program_id,
         pr.name as program_name,
         pr.manager_id as program_manager_id,
         p.created_by,
         u."name" as applicant_name,
         u."email" as applicant_email,
         p.project_type,
         p.title,
         p.reference_code,
         p.location,
         p.status,
         p.current_round,
         p.created_at,
         p.updated_at
       from public.projects p
       join public.programs pr on pr.id = p.program_id
       join public."user" u on u."id" = p.created_by
       where p.id = $1`,
      [projectId],
    );

    const projectRow = projectResult.rows[0];
    if (!projectRow) return null;

    const [infraResult, beneficiariesResult, costsResult, reviewResult] = await Promise.all([
      client.query<{
        situation: string;
        risk: string;
        goal: string;
        mission_adherence: string;
        change: string;
        sustainability: string;
        funds_needed_by: string;
        additional_info: string;
      }>(
        `select
           situation,
           risk,
           goal,
           mission_adherence,
           change,
           sustainability,
           to_char(funds_needed_by, 'YYYY-MM-DD') as funds_needed_by,
           additional_info
         from public.infrastructure_requests
         where project_id = $1`,
        [projectId],
      ),
      client.query<{
        id: string;
        name: string;
        additional_info: string | null;
        family_members: number;
        age: number;
      }>(
        `select id, name, additional_info, family_members, age
         from public.beneficiaries
         where project_id = $1
         order by sort_order asc, id asc`,
        [projectId],
      ),
      client.query<{
        id: string;
        description: string;
        amount: string;
        category: CostCategory;
      }>(
        `select id, description, amount::text as amount, category
         from public.project_costs
         where project_id = $1
         order by sort_order asc, id asc`,
        [projectId],
      ),
      client.query<{
        id: string;
        round_number: number;
        reviewed_by: string | null;
        outcome: ReviewOutcome;
        date_sent: Date | string | null;
        created_at: Date | string;
      }>(
        `select id, round_number, reviewed_by, outcome, date_sent, created_at
         from public.project_reviews
         where project_id = $1
         order by round_number desc
         limit 1`,
        [projectId],
      ),
    ]);

    const latestReviewRow = reviewResult.rows[0];
    let latestReview: ProjectReviewRecord | null = null;

    if (latestReviewRow) {
      const itemsResult = await client.query<{
        id: string;
        field_key: ReviewFieldKey;
        status: ReviewStatus;
        feedback: string;
        is_locked: boolean;
      }>(
        `select id, field_key, status, feedback, is_locked
         from public.project_review_items
         where review_id = $1`,
        [latestReviewRow.id],
      );

      latestReview = {
        id: latestReviewRow.id,
        roundNumber: latestReviewRow.round_number,
        reviewedBy: latestReviewRow.reviewed_by,
        outcome: latestReviewRow.outcome,
        dateSent: latestReviewRow.date_sent
          ? new Date(latestReviewRow.date_sent).toISOString()
          : null,
        createdAt: new Date(latestReviewRow.created_at).toISOString(),
        items: itemsResult.rows.map((item) => ({
          id: item.id,
          fieldKey: item.field_key,
          status: item.status,
          feedback: item.feedback,
          isLocked: item.is_locked,
        })),
      };
    }

    const infraRow = infraResult.rows[0];

    return {
      id: projectRow.id,
      programId: projectRow.program_id,
      programName: projectRow.program_name,
      programManagerId: projectRow.program_manager_id,
      createdBy: projectRow.created_by,
      applicantName: projectRow.applicant_name,
      applicantEmail: projectRow.applicant_email,
      projectType: projectRow.project_type,
      title: projectRow.title,
      referenceCode: projectRow.reference_code,
      location: projectRow.location,
      status: projectRow.status,
      currentRound: projectRow.current_round,
      createdAt: new Date(projectRow.created_at).toISOString(),
      updatedAt: new Date(projectRow.updated_at).toISOString(),
      infrastructure: infraRow
        ? {
            situation: infraRow.situation,
            risk: infraRow.risk,
            goal: infraRow.goal,
            mission: infraRow.mission_adherence,
            change: infraRow.change,
            sustainability: infraRow.sustainability,
            fundsNeededBy: infraRow.funds_needed_by,
            additionalInfo: infraRow.additional_info,
          }
        : null,
      beneficiaries: beneficiariesResult.rows.map((row) => ({
        id: row.id,
        name: row.name,
        info: row.additional_info ?? "",
        familyMembers: String(row.family_members),
        age: String(row.age),
      })),
      costs: costsResult.rows.map((row) => ({
        id: row.id,
        description: row.description,
        amount: row.amount,
        category: row.category,
      })),
      latestReview,
    };
  } finally {
    client.release();
  }
}
