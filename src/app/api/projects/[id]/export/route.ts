import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import {
  buildExportFilename,
  buildProjectExportModel,
  isProjectFullyApproved,
  serializeExportToCsvZip,
  serializeExportToXlsx,
} from "@/lib/project-export";
import { isUuid } from "@/lib/project-validation";
import { getProjectWithDetails } from "@/lib/projects";
import { canExportFxTotals, isAdminUser, isProgramManagerUser } from "@/lib/roles";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to export a project." }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format");
  if (format !== "csv" && format !== "xlsx") {
    return Response.json(
      { ok: false, error: "Select a valid export format (csv or xlsx)." },
      { status: 400 },
    );
  }

  const project = await getProjectWithDetails(projectId);
  if (!project) {
    return Response.json({ ok: false, error: "Project not found." }, { status: 404 });
  }

  const admin = isAdminUser(session.user);
  const isOwner = session.user.id === project.createdBy;
  const isProgramManager =
    isProgramManagerUser(session.user) && project.programManagerIds.includes(session.user.id);

  if (!admin && !isOwner && !isProgramManager) {
    return Response.json(
      { ok: false, error: "You do not have access to export this project." },
      { status: 403 },
    );
  }

  if (!isProjectFullyApproved(project)) {
    return Response.json(
      { ok: false, error: "Only fully approved projects can be exported." },
      { status: 409 },
    );
  }

  const includeFxTotals = canExportFxTotals(session.user);
  const model = buildProjectExportModel(project, { includeFxTotals });

  if (format === "csv") {
    const zipBytes = serializeExportToCsvZip(model);
    const filename = buildExportFilename(project, "zip");
    return new Response(new Uint8Array(zipBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const xlsxBytes = await serializeExportToXlsx(model);
  const filename = buildExportFilename(project, "xlsx");
  return new Response(new Uint8Array(xlsxBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
