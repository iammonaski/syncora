/** Extract the current page id from the workspace route pathname. */
export function getPageIdFromPathname(
  pathname: string | null,
  workspaceId: string
): string | null {
  if (!pathname) return null;
  const prefix = `/w/${workspaceId}/p/`;
  if (!pathname.startsWith(prefix)) return null;
  const remainder = pathname.slice(prefix.length);
  const pageId = remainder.split("/")[0];
  return pageId ? decodeURIComponent(pageId) : null;
}
