import { DataroomApplicantView } from "./dataroom-applicant-view";

export default async function DataroomApplicantPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DataroomApplicantView projectId={id} previewMode />;
}
