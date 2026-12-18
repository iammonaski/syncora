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
