import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import {
  canAccessProjectDataroom,
  canUploadToProjectDataroom,
  getDataroomState,
  getProjectDataroomMeta,
  isDataroomReviewer,
} from "@/lib/dataroom-server";
import { pool } from "@/lib/db";
import { isUuid } from "@/lib/project-validation";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ ok: false, error: "Sign in to view the Dataroom." }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!isUuid(projectId)) {
    return Response.json({ ok: false, error: "Invalid project ID." }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    const project = await getProjectDataroomMeta(projectId, client);
    if (!project) {
      return Response.json({ ok: false, error: "Project not found." }, { status: 404 });
    }

    const canAccess = await canAccessProjectDataroom(session.user, project);
    if (!canAccess) {
      return Response.json(
        { ok: false, error: "You do not have access to this project's Dataroom." },
        { status: 403 },
      );
    }

    const [dataroom, canReview, canUpload] = await Promise.all([
      getDataroomState(projectId, project.displayLabel, client),
      isDataroomReviewer(session.user),
      canUploadToProjectDataroom(session.user, project),
    ]);

    return Response.json({
      ok: true,
      dataroom,
      canReview,
      canUpload,
      project: {
        id: project.id,
        title: project.title,
        reference: project.referenceCode ?? `PRJ-${project.id.slice(0, 8).toUpperCase()}`,
        displayLabel: project.displayLabel,
        programName: project.programName,
      },
    });
  } catch (error) {
    console.error("Failed to load Dataroom state:", error);
    return Response.json({ ok: false, error: "Could not load Dataroom." }, { status: 500 });
  } finally {
    client.release();
  }
}
