import { z } from "zod";

export const ConversationMetadataSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(200),
  createdAt: z.number(),
  updatedAt: z.number(),
  messageCount: z.number().int().nonnegative().default(0),
});

export const ConversationListItemSchema = ConversationMetadataSchema;

export type ConversationMetadata = z.infer<typeof ConversationMetadataSchema>;
export type ConversationListItem = z.infer<typeof ConversationListItemSchema>;

export function validateSessionId(sessionId: string): boolean {
  try {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(sessionId);
  } catch {
    return false;
  }
}

export function sanitizeSessionId(sessionId: string): string {
  return sessionId.replace(/[^a-zA-Z0-9-_]/g, "");
}

export const CONVERSATIONS_DIR = "conversations";