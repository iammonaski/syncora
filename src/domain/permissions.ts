export const workspaceRoles = ["owner", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];

export type Permission =
  | "pages:read"
  | "pages:write"
  | "content:write"
  | "comments:write"
  | "members:manage"
  | "workspace:delete";

const viewerPermissions: ReadonlySet<Permission> = new Set<Permission>([
  "pages:read",
]);

const editorPermissions: ReadonlySet<Permission> = new Set<Permission>([
  ...viewerPermissions,
  "pages:write",
  "content:write",
  "comments:write",
]);

const ownerPermissions: ReadonlySet<Permission> = new Set<Permission>([
  ...editorPermissions,
  "members:manage",
  "workspace:delete",
]);

const matrix: Record<WorkspaceRole, ReadonlySet<Permission>> = {
  viewer: viewerPermissions,
  editor: editorPermissions,
  owner: ownerPermissions,
};

/** Return true if `role` is allowed to perform `permission`. */
export function can(role: WorkspaceRole, permission: Permission): boolean {
  const allowed = matrix[role];
  return allowed ? allowed.has(permission) : false;
}

export function isWorkspaceRole(value: string): value is WorkspaceRole {
  return (workspaceRoles as readonly string[]).includes(value);
}
