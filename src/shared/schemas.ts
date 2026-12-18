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
