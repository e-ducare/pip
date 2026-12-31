import "server-only";

import { isAdminUser, isProgramManagerUser } from "./roles";
import { pool } from "./db";
import {
  isUuid,
  type CostCategory,
  type ProjectCurrency,
  type ProjectStatus,
  type ProjectType,
  type ReviewFieldKey,
  type ReviewOutcome,
  type ReviewStatus,
  type SponsorshipHeaderFieldKey,
} from "./project-validation";

export type ProgramOption = {
  id: string;
  name: string;
};

export type ProjectBeneficiaryRecord = {
  id: string;
  firstname: string;
  surname: string;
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

export type SponsorshipStudentRecord = {
  id: string;
  firstname: string;
  surname: string;
  schoolName: string;
  age: string;
  grade: string;
  nextGradeDate: string;
  siblingsTotal: string;
  siblingsAtCanaan: string;
  isBoarding: boolean;
  costSchoolFee: string;
  costUniformClothes: string;
  costGirlsNeeds: string;
  costHealthInsurance: string;
  costStationaryBooks: string;
  costTransportation: string;
  costPocketMoney: string;
  costNationalExams: string;
  costFood: string;
  costCare: string;
  costOther: string;
  totalLocal: string;
  totalUsd: string;
  monthlyUsd: string | null;
  totalEur: string;
  monthlyEur: string | null;
};

export type SponsorshipRequestRecord = {
  projectDurationMonths: number | null;
  situation: string;
  risk: string;
  goal: string;
  mission: string;
  change: string;
  sustainability: string;
  fxRateToUsd: string | null;
  fxRateToEur: string | null;
  fxRateLockedAt: string | null;
  totalLocal: string;
  totalUsd: string;
  monthlyUsd: string | null;
  totalEur: string;
  monthlyEur: string | null;
};

export type ProjectSummaryItem = {
  id: string;
  programId: string;
  programName: string;
  projectType: ProjectType;
  title: string;
  status: ProjectStatus;
  isFullyApproved: boolean;
  createdAt: string;
  submittedAt: string | null;
  updatedAt: string;
};

export type ProjectReviewItemRecord = {
  id: string;
  fieldKey: ReviewFieldKey;
  status: ReviewStatus;
  feedback: string;
  isLocked: boolean;
};

export type SponsorshipHeaderReviewItemRecord = {
  id: string;
  fieldKey: SponsorshipHeaderFieldKey;
  status: ReviewStatus;
  feedback: string;
  isLocked: boolean;
};

export type SponsorshipStudentReviewItemRecord = {
  id: string;
  studentId: string;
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
  sponsorshipHeaderItems: SponsorshipHeaderReviewItemRecord[];
  sponsorshipStudentItems: SponsorshipStudentReviewItemRecord[];
};

export type ProjectDetail = {
  id: string;
  programId: string;
  programName: string;
  programManagerIds: string[];
  createdBy: string;
  applicantName: string;
  applicantEmail: string;
  projectType: ProjectType;
  title: string;
  referenceCode: string | null;
  location: string;
  currency: ProjectCurrency;
  status: ProjectStatus;
  currentRound: number;
  createdAt: string;
  submittedAt: string | null;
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
  sponsorship: SponsorshipRequestRecord | null;
  sponsorshipStudents: SponsorshipStudentRecord[];
  beneficiaries: ProjectBeneficiaryRecord[];
  costs: ProjectCostRecord[];
  latestReview: ProjectReviewRecord | null;
};

type SessionUserLike = {
  id: string;
  email: string;
  role?: string | null;
};

export async function listProgramsForUser(user: SessionUserLike): Promise<ProgramOption[]> {
  const admin = isAdminUser(user);
  if (!admin && !isProgramManagerUser(user)) {
    return [];
  }
  const client = await pool.connect();
  try {
    const query = admin
      ? {
          text: `select id, name from public.programs order by name asc`,
          values: [] as string[],
        }
      : {
          text: `select p.id, p.name
                 from public.programs p
                 join public.program_managers pm on pm.program_id = p.id
                 where pm.user_id = $1
                 order by p.name asc`,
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
      program_manager_ids: string[];
      created_by: string;
      applicant_name: string;
      applicant_email: string;
      project_type: ProjectType;
      title: string;
      reference_code: string | null;
      location: string;
      currency: ProjectCurrency;
      status: ProjectStatus;
      current_round: number;
      created_at: Date | string;
      submitted_at: Date | string | null;
      updated_at: Date | string;
    }>(
      `select
         p.id,
         p.program_id,
         pr.name as program_name,
         array(
           select pm.user_id from public.program_managers pm where pm.program_id = pr.id
         ) as program_manager_ids,
         p.created_by,
         u."name" as applicant_name,
         u."email" as applicant_email,
         p.project_type,
         p.title,
         p.reference_code,
         p.location,
         p.currency,
         p.status,
         p.current_round,
         p.created_at,
         p.submitted_at,
         p.updated_at
       from public.projects p
       join public.programs pr on pr.id = p.program_id
       join public."user" u on u."id" = p.created_by
       where p.id = $1`,
      [projectId],
    );

    const projectRow = projectResult.rows[0];
    if (!projectRow) return null;

    const [
      infraResult,
      beneficiariesResult,
      costsResult,
      reviewResult,
      sponsorshipResult,
      sponsorshipStudentsResult,
    ] = await Promise.all([
      client.query<{
        situation: string;
        risk: string;
        goal: string;
        mission_adherence: string;
        change: string;
        sustainability: string;
        funds_needed_by: string | null;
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
        firstname: string;
        surname: string;
        additional_info: string | null;
        family_members: number;
        age: number;
      }>(
        `select id, firstname, surname, additional_info, family_members, age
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
      client.query<{
        project_duration_months: number | null;
        situation: string;
        risk: string;
        goal: string;
        mission_adherence: string;
        change: string;
        sustainability: string;
        fx_rate_to_usd: string | null;
        fx_rate_to_eur: string | null;
        fx_rate_locked_at: Date | string | null;
        total_local: string;
        total_usd: string;
        monthly_usd: string | null;
        total_eur: string;
        monthly_eur: string | null;
      }>(
        `select
           project_duration_months,
           situation,
           risk,
           goal,
           mission_adherence,
           change,
           sustainability,
           fx_rate_to_usd::text as fx_rate_to_usd,
           fx_rate_to_eur::text as fx_rate_to_eur,
           fx_rate_locked_at,
           total_local::text as total_local,
           total_usd::text as total_usd,
           monthly_usd::text as monthly_usd,
           total_eur::text as total_eur,
           monthly_eur::text as monthly_eur
         from public.sponsorship_requests
         where project_id = $1`,
        [projectId],
      ),
      client.query<{
        id: string;
        firstname: string;
        surname: string;
        school_name: string;
        age: number | null;
        grade: string;
        next_grade_date: string | null;
        siblings_total: number | null;
        siblings_at_canaan: number | null;
        is_boarding: boolean;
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
        total_local: string;
        total_usd: string;
        monthly_usd: string | null;
        total_eur: string;
        monthly_eur: string | null;
      }>(
        `select
           id,
           firstname,
           surname,
           school_name,
           age,
           grade,
           to_char(next_grade_date, 'YYYY-MM-DD') as next_grade_date,
           siblings_total,
           siblings_at_canaan,
           is_boarding,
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
           cost_other::text as cost_other,
           total_local::text as total_local,
           total_usd::text as total_usd,
           monthly_usd::text as monthly_usd,
           total_eur::text as total_eur,
           monthly_eur::text as monthly_eur
         from public.sponsorship_students
         where project_id = $1
         order by sort_order asc, id asc`,
        [projectId],
      ),
    ]);

    const latestReviewRow = reviewResult.rows[0];
    let latestReview: ProjectReviewRecord | null = null;

    if (latestReviewRow) {
      if (projectRow.project_type === "sponsorship") {
        const sponsorshipItemsResult = await client.query<{
          id: string;
          field_key: SponsorshipHeaderFieldKey | null;
          student_id: string | null;
          status: ReviewStatus;
          feedback: string;
          is_locked: boolean;
        }>(
          `select id, field_key, student_id, status, feedback, is_locked
           from public.sponsorship_review_items
           where review_id = $1`,
          [latestReviewRow.id],
        );

        const headerItems: SponsorshipHeaderReviewItemRecord[] = [];
        const studentItems: SponsorshipStudentReviewItemRecord[] = [];
        for (const item of sponsorshipItemsResult.rows) {
          if (item.field_key) {
            headerItems.push({
              id: item.id,
              fieldKey: item.field_key,
              status: item.status,
              feedback: item.feedback,
              isLocked: item.is_locked,
            });
          } else if (item.student_id) {
            studentItems.push({
              id: item.id,
              studentId: item.student_id,
              status: item.status,
              feedback: item.feedback,
              isLocked: item.is_locked,
            });
          }
        }

        latestReview = {
          id: latestReviewRow.id,
          roundNumber: latestReviewRow.round_number,
          reviewedBy: latestReviewRow.reviewed_by,
          outcome: latestReviewRow.outcome,
          dateSent: latestReviewRow.date_sent
            ? new Date(latestReviewRow.date_sent).toISOString()
            : null,
          createdAt: new Date(latestReviewRow.created_at).toISOString(),
          items: [],
          sponsorshipHeaderItems: headerItems,
          sponsorshipStudentItems: studentItems,
        };
      } else {
        const itemsResult = await client.query<{
          id: string;
          field_key: ReviewFieldKey;
          status: ReviewStatus;
          feedback: string;
          is_locked: boolean;
        }>(
          `select id, field_key, status, feedback, is_locked
           from public.infrastructure_review_items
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
          sponsorshipHeaderItems: [],
          sponsorshipStudentItems: [],
        };
      }
    }

    const infraRow = infraResult.rows[0];
    const sponsorshipRow = sponsorshipResult.rows[0];

    return {
      id: projectRow.id,
      programId: projectRow.program_id,
      programName: projectRow.program_name,
      programManagerIds: projectRow.program_manager_ids,
      createdBy: projectRow.created_by,
      applicantName: projectRow.applicant_name,
      applicantEmail: projectRow.applicant_email,
      projectType: projectRow.project_type,
      title: projectRow.title,
      referenceCode: projectRow.reference_code,
      location: projectRow.location,
      currency: projectRow.currency,
      status: projectRow.status,
      currentRound: projectRow.current_round,
      createdAt: new Date(projectRow.created_at).toISOString(),
      submittedAt: projectRow.submitted_at ? new Date(projectRow.submitted_at).toISOString() : null,
      updatedAt: new Date(projectRow.updated_at).toISOString(),
      infrastructure: infraRow
        ? {
            situation: infraRow.situation,
            risk: infraRow.risk,
            goal: infraRow.goal,
            mission: infraRow.mission_adherence,
            change: infraRow.change,
            sustainability: infraRow.sustainability,
            fundsNeededBy: infraRow.funds_needed_by ?? "",
            additionalInfo: infraRow.additional_info,
          }
        : null,
      sponsorship: sponsorshipRow
        ? {
            projectDurationMonths: sponsorshipRow.project_duration_months,
            situation: sponsorshipRow.situation,
            risk: sponsorshipRow.risk,
            goal: sponsorshipRow.goal,
            mission: sponsorshipRow.mission_adherence,
            change: sponsorshipRow.change,
            sustainability: sponsorshipRow.sustainability,
            fxRateToUsd: sponsorshipRow.fx_rate_to_usd,
            fxRateToEur: sponsorshipRow.fx_rate_to_eur,
            fxRateLockedAt: sponsorshipRow.fx_rate_locked_at
              ? new Date(sponsorshipRow.fx_rate_locked_at).toISOString()
              : null,
            totalLocal: sponsorshipRow.total_local,
            totalUsd: sponsorshipRow.total_usd,
            monthlyUsd: sponsorshipRow.monthly_usd,
            totalEur: sponsorshipRow.total_eur,
            monthlyEur: sponsorshipRow.monthly_eur,
          }
        : null,
      sponsorshipStudents: sponsorshipStudentsResult.rows.map((row) => ({
        id: row.id,
        firstname: row.firstname,
        surname: row.surname,
        schoolName: row.school_name,
        age: row.age === null ? "" : String(row.age),
        grade: row.grade,
        nextGradeDate: row.next_grade_date ?? "",
        siblingsTotal: row.siblings_total === null ? "" : String(row.siblings_total),
        siblingsAtCanaan: row.siblings_at_canaan === null ? "" : String(row.siblings_at_canaan),
        isBoarding: row.is_boarding,
        costSchoolFee: row.cost_school_fee,
        costUniformClothes: row.cost_uniform_clothes,
        costGirlsNeeds: row.cost_girls_needs,
        costHealthInsurance: row.cost_health_insurance,
        costStationaryBooks: row.cost_stationary_books,
        costTransportation: row.cost_transportation,
        costPocketMoney: row.cost_pocket_money,
        costNationalExams: row.cost_national_exams,
        costFood: row.cost_food,
        costCare: row.cost_care,
        costOther: row.cost_other,
        totalLocal: row.total_local,
        totalUsd: row.total_usd,
        monthlyUsd: row.monthly_usd,
        totalEur: row.total_eur,
        monthlyEur: row.monthly_eur,
      })),
      beneficiaries: beneficiariesResult.rows.map((row) => ({
        id: row.id,
        firstname: row.firstname,
        surname: row.surname,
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

export async function listProjectsForDashboard(user: SessionUserLike): Promise<{
  inProgress: ProjectSummaryItem[];
  submitted: ProjectSummaryItem[];
}> {
  const admin = isAdminUser(user);
  const programManager = isProgramManagerUser(user);
  const client = await pool.connect();
  const fullyApprovedSelect = `
    (
      p.status = 'approved'
      and lr.outcome = 'approved'
      and (
        (
          p.project_type = 'infrastructure'
          and exists (
            select 1 from public.infrastructure_requests ir
            where ir.project_id = p.id
          )
          and (
            select count(distinct iri.field_key)
            from public.infrastructure_review_items iri
            where iri.review_id = lr.id
              and iri.status = 'approved'
              and iri.field_key in (
                'situation', 'risk', 'goal', 'mission', 'change', 'sustainability',
                'beneficiaries', 'costs', 'fundsNeededBy', 'additionalInfo'
              )
          ) = 10
        )
        or (
          p.project_type = 'sponsorship'
          and exists (
            select 1 from public.sponsorship_requests sr
            where sr.project_id = p.id
          )
          and (
            select count(distinct sri.field_key)
            from public.sponsorship_review_items sri
            where sri.review_id = lr.id
              and sri.status = 'approved'
              and sri.field_key in (
                'title', 'location', 'projectDurationMonths',
                'situation', 'risk', 'goal', 'mission', 'change', 'sustainability'
              )
          ) = 9
          and not exists (
            select 1 from public.sponsorship_students ss
            where ss.project_id = p.id
              and not exists (
                select 1 from public.sponsorship_review_items sri
                where sri.review_id = lr.id
                  and sri.student_id = ss.id
                  and sri.status = 'approved'
              )
          )
        )
      )
    ) as is_fully_approved`;
  const latestReviewJoin = `
    left join lateral (
      select pr2.id, pr2.outcome
      from public.project_reviews pr2
      where pr2.project_id = p.id
      order by pr2.round_number desc
      limit 1
    ) lr on true`;
  try {
    const query = admin
      ? {
          text: `select
                   p.id,
                   p.program_id,
                   pr.name as program_name,
                   p.project_type,
                   p.title,
                   p.status,
                   ${fullyApprovedSelect},
                   p.created_at,
                   p.submitted_at,
                   p.updated_at
                 from public.projects p
                 join public.programs pr on pr.id = p.program_id
                 ${latestReviewJoin}
                 order by p.updated_at desc`,
          values: [] as string[],
        }
      : programManager
        ? {
            text: `select
                     p.id,
                     p.program_id,
                     pr.name as program_name,
                     p.project_type,
                     p.title,
                     p.status,
                     ${fullyApprovedSelect},
                     p.created_at,
                     p.submitted_at,
                     p.updated_at
                   from public.projects p
                   join public.programs pr on pr.id = p.program_id
                   ${latestReviewJoin}
                   where p.created_by = $1
                     or exists (
                       select 1 from public.program_managers pm
                       where pm.program_id = pr.id and pm.user_id = $1
                     )
                   order by p.updated_at desc`,
            values: [user.id],
          }
        : {
            text: `select
                     p.id,
                     p.program_id,
                     pr.name as program_name,
                     p.project_type,
                     p.title,
                     p.status,
                     ${fullyApprovedSelect},
                     p.created_at,
                     p.submitted_at,
                     p.updated_at
                   from public.projects p
                   join public.programs pr on pr.id = p.program_id
                   ${latestReviewJoin}
                   where p.created_by = $1
                   order by p.updated_at desc`,
            values: [user.id],
          };

    const { rows } = await client.query<{
      id: string;
      program_id: string;
      program_name: string;
      project_type: ProjectType;
      title: string;
      status: ProjectStatus;
      is_fully_approved: boolean;
      created_at: Date | string;
      submitted_at: Date | string | null;
      updated_at: Date | string;
    }>(query.text, query.values);

    const mapped: ProjectSummaryItem[] = rows.map((row) => ({
      id: row.id,
      programId: row.program_id,
      programName: row.program_name,
      projectType: row.project_type,
      title: row.title,
      status: row.status,
      isFullyApproved: Boolean(row.is_fully_approved),
      createdAt: new Date(row.created_at).toISOString(),
      submittedAt: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
      updatedAt: new Date(row.updated_at).toISOString(),
    }));

    return {
      inProgress: mapped.filter((item) => item.status === "in_progress"),
      submitted: mapped.filter((item) => item.status !== "in_progress"),
    };
  } finally {
    client.release();
  }
}

export async function findInProgressSponsorshipForUser(
  userId: string,
  programId?: string,
): Promise<ProjectSummaryItem | null> {
  const client = await pool.connect();
  try {
    const query =
      programId && isUuid(programId)
        ? {
            text: `select
                   p.id,
                   p.program_id,
                   pr.name as program_name,
                   p.project_type,
                   p.title,
                   p.status,
                   p.created_at,
                   p.submitted_at,
                   p.updated_at
                 from public.projects p
                 join public.programs pr on pr.id = p.program_id
                 where p.created_by = $1
                   and p.program_id = $2
                   and p.project_type = 'sponsorship'
                   and p.status = 'in_progress'
                 order by p.updated_at desc
                 limit 1`,
            values: [userId, programId],
          }
        : {
            text: `select
                   p.id,
                   p.program_id,
                   pr.name as program_name,
                   p.project_type,
                   p.title,
                   p.status,
                   p.created_at,
                   p.submitted_at,
                   p.updated_at
                 from public.projects p
                 join public.programs pr on pr.id = p.program_id
                 where p.created_by = $1
                   and p.project_type = 'sponsorship'
                   and p.status = 'in_progress'
                 order by p.updated_at desc
                 limit 1`,
            values: [userId],
          };

    const { rows } = await client.query<{
      id: string;
      program_id: string;
      program_name: string;
      project_type: ProjectType;
      title: string;
      status: ProjectStatus;
      created_at: Date | string;
      submitted_at: Date | string | null;
      updated_at: Date | string;
    }>(query.text, query.values);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      programId: row.program_id,
      programName: row.program_name,
      projectType: row.project_type,
      title: row.title,
      status: row.status,
      isFullyApproved: false,
      createdAt: new Date(row.created_at).toISOString(),
      submittedAt: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } finally {
    client.release();
  }
}
