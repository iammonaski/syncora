import { z } from "zod";

export const echoPayloadSchema = z.object({
  message: z.string().min(1).max(500),
});

export type EchoPayload = z.infer<typeof echoPayloadSchema>;

export interface EchoReply {
  ok: boolean;
  message: string;
  timestamp: string;
}

export const createBoardSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Board name is required")
    .max(80, "Board name must be 80 characters or fewer"),
});

export type CreateBoardInput = z.infer<typeof createBoardSchema>;

export const getBoardSchema = z.object({
  boardId: z.string().uuid("Invalid board ID"),
});

export const joinBoardSchema = z.object({
  inviteCode: z.string().trim().min(1, "Invite code is required"),
});

// --- Collaboration engine & realtime sync schemas ---

export const taskStatusSchema = z.enum(["todo", "doing", "done"]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const editableFieldSchema = z.enum([
  "title",
  "description",
  "status",
  "assigneeId",
  "dueAt",
  "position",
]);
export type EditableField = z.infer<typeof editableFieldSchema>;

export const taskSchema = z.object({
  id: z.string().uuid(),
  boardId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().max(5000).nullable(),
  status: taskStatusSchema,
  assigneeId: z.string().nullable(),
  dueAt: z.string().datetime().nullable(),
  position: z.string().min(1),
  fieldVersions: z.record(z.string(), z.number().int().nonnegative()),
  createdBy: z.string().min(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable(),
});
export type Task = z.infer<typeof taskSchema>;

export const opTypeSchema = z.enum([
  "task.create",
  "task.update",
  "task.move",
  "task.delete",
]);
export type OpType = z.infer<typeof opTypeSchema>;

export const taskCreatePatchSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).nullable().optional(),
  status: taskStatusSchema.default("todo"),
  assigneeId: z.string().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  position: z.string().min(1).optional(),
});

export const taskUpdatePatchSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(5000).nullable().optional(),
    status: taskStatusSchema.optional(),
    assigneeId: z.string().nullable().optional(),
    dueAt: z.string().datetime().nullable().optional(),
    position: z.string().min(1).optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, {
    message: "Update patch must include at least one field",
  });

export const taskMovePatchSchema = z.object({
  status: taskStatusSchema,
  position: z.string().min(1),
});

export const taskDeletePatchSchema = z.object({});

const baseOpSchema = z.object({
  opId: z.string().uuid(),
  boardId: z.string().uuid(),
  taskId: z.string().uuid(),
  baseVersions: z.record(z.string(), z.number().int().nonnegative()),
});

export const opSchema = z.discriminatedUnion("type", [
  baseOpSchema.extend({
    type: z.literal("task.create"),
    patch: taskCreatePatchSchema,
  }),
  baseOpSchema.extend({
    type: z.literal("task.update"),
    patch: taskUpdatePatchSchema,
  }),
  baseOpSchema.extend({
    type: z.literal("task.move"),
    patch: taskMovePatchSchema,
  }),
  baseOpSchema.extend({
    type: z.literal("task.delete"),
    patch: taskDeletePatchSchema,
  }),
]);
export type Op = z.infer<typeof opSchema>;

export const opConflictSchema = z.object({
  current: z.unknown(),
  version: z.number().int().nonnegative(),
});
export type OpConflict = z.infer<typeof opConflictSchema>;

export const opRejectReasonSchema = z.enum([
  "not_member",
  "task_deleted",
  "task_not_found",
  "invalid",
  "error",
]);
export type OpRejectReason = z.infer<typeof opRejectReasonSchema>;

export type OpResult =
  | { opId: string; status: "applied"; seq: number; task: Task }
  | { opId: string; status: "duplicate"; seq: number; task: Task }
  | {
      opId: string;
      status: "conflict";
      conflicts: Record<string, OpConflict>;
      task: Task;
    }
  | { opId: string; status: "rejected"; reason: OpRejectReason };

export const boardEventSchema = z.object({
  id: z.string().uuid(),
  boardId: z.string().uuid(),
  seq: z.number().int().positive(),
  opId: z.string().uuid(),
  actorId: z.string().min(1),
  taskId: z.string().uuid(),
  type: opTypeSchema,
  patch: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime(),
});
export type BoardEvent = z.infer<typeof boardEventSchema>;

export type AppliedBoardEvent = BoardEvent & {
  task: Task;
};

export const boardJoinSchema = z.object({
  boardId: z.string().uuid(),
  lastSeq: z.number().int().nonnegative(),
});
export type BoardJoinPayload = z.infer<typeof boardJoinSchema>;

export const boardJoinResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), boardId: z.string().uuid() }),
  z.object({
    ok: z.literal(false),
    boardId: z.string().uuid().optional(),
    reason: z.enum(["invalid", "not_member", "error"]),
  }),
]);
export type BoardJoinResult = z.infer<typeof boardJoinResultSchema>;

export type BoardSyncPayload =
  | { boardId: string; events: AppliedBoardEvent[]; seq: number }
  | { boardId: string; snapshot: Task[]; seq: number };

export interface PresenceUser {
  userId: string;
  name: string;
  image: string | null;
  color: string;
}
