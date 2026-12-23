import { PageClient } from "./page-client";

export default async function PageRoute({
  params,
}: {
  params: Promise<{ workspaceId: string; pageId: string }>;
}) {
  const { workspaceId, pageId } = await params;
  return <PageClient workspaceId={workspaceId} pageId={pageId} />;
}
