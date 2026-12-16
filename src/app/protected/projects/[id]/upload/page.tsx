import { redirect } from "next/navigation";

export default async function LegacyDataroomUploadRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/protected/projects/${encodeURIComponent(id)}/dataroom`);
}
