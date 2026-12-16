import { DataroomReviewerView } from "./dataroom-reviewer-view";

export default async function DataroomReviewerPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DataroomReviewerView projectId={id} previewMode />;
}
