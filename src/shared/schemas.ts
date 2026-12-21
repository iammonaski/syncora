import { z } from "zod";
import { presencePalette } from "@/domain/colors";

export const workspaceRoleSchema = z.enum(["owner", "editor", "viewer"]);
export type WorkspaceRoleValue = z.infer<typeof workspaceRoleSchema>;

export const uuidSchema = z.string().uuid();

// --- Workspaces ---

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Workspace name is required")
    .max(80, "Workspace name must be 80 characters or fewer"),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const getWorkspaceSchema = z.object({
  workspaceId: uuidSchema,
});

export const joinWorkspaceSchema = z.object({
  inviteCode: z.string().trim().min(1, "Invite code is required"),
});

export const regenerateInviteSchema = z.object({
  workspaceId: uuidSchema,
});

// --- Members ---

export const listMembersSchema = z.object({
  workspaceId: uuidSchema,
});

export const resolveMembersSchema = z.object({
  workspaceId: uuidSchema,
  userIds: z.array(z.string().trim().min(1)).min(1).max(100),
});

export const changeMemberRoleSchema = z.object({
  workspaceId: uuidSchema,
  userId: z.string().min(1),
  role: workspaceRoleSchema,
});

export const removeMemberSchema = z.object({
  workspaceId: uuidSchema,
  userId: z.string().min(1),
});

// --- Pages ---

export const pageTitleSchema = z
  .string()
  .trim()
  .min(1, "Page title is required")
  .max(200, "Title must be 200 characters or fewer");

export const createPageSchema = z.object({
  workspaceId: uuidSchema,
  parentId: uuidSchema.nullable().optional(),
  title: pageTitleSchema.default("Untitled"),
});

export const listPagesSchema = z.object({
  workspaceId: uuidSchema,
});

export const renamePageSchema = z.object({
  pageId: uuidSchema,
  title: pageTitleSchema,
});

export const setPageIconSchema = z.object({
  pageId: uuidSchema,
  icon: z.string().trim().min(1).max(16).nullable(),
});

export const movePageSchema = z.object({
  pageId: uuidSchema,
  parentId: uuidSchema.nullable(),
  afterId: uuidSchema.nullable(),
});

export const deletePageSchema = z.object({
  pageId: uuidSchema,
});

export const restorePageSchema = z.object({
  pageId: uuidSchema,
});

// --- Stateless collaboration messages ---

export const treeChangedMessageSchema = z.object({
  type: z.literal("tree:changed"),
  workspaceId: uuidSchema,
});

export type TreeChangedMessage = z.infer<typeof treeChangedMessageSchema>;

// --- Awareness (cosmetic, validated before display) ---

export const presenceColorSchema = z.enum(presencePalette);

export const workspacePresenceSchema = z.object({
  userId: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(200),
  color: presenceColorSchema,
  pageId: uuidSchema.nullable(),
});

export type WorkspacePresence = z.infer<typeof workspacePresenceSchema>;
