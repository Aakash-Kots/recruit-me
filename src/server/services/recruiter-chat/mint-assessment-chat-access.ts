import { and, eq } from "drizzle-orm";
import {
  RECRUITER_CHAT_DEFAULT_THREAD_TITLE,
  RECRUITER_CHAT_WS_PATH,
} from "@/lib/constants/recruiter-chat";
import { AssessmentChatThreadNotFoundError } from "@/lib/errors/recruiter-chat";
import { mintAssessmentChatAccessToken } from "@/lib/helpers/recruiter-chat/assessment-chat-access-token";
import type { AssessmentChatAccess } from "@/lib/types/recruiter-chat";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotThread } from "@/server/db/schema";
import { findWorkbenchAssessmentForOrganization } from "@/server/services/workbench/helpers";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintAssessmentChatAccessServiceInput = {
  userId: string;
  organizationId: string;
  assessmentId: string;
  /** Null opens a fresh thread and returns its id; otherwise the socket attaches here. */
  threadId: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The client never learns the Hono base directly; it is rewritten from the same
// public URL the app already reads, so a socket needs no new env var.
/** Rewrite the public API base to a ws(s) URL and append the chat socket path. */
function toChatSocketUrl(apiBaseUrl: string): string {
  const url = new URL(RECRUITER_CHAT_WS_PATH, apiBaseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Deliberately does not write user/assistant rows: those are the socket's to write
// when a `user_message` arrives, so a token that is never used leaves no phantom turn.
/** Authorize a member and mint a scoped socket token for one thread on one assessment. */
export async function mintAssessmentChatAccess({
  userId,
  organizationId,
  assessmentId,
  threadId,
  database = db,
}: MintAssessmentChatAccessServiceInput): Promise<AssessmentChatAccess> {
  await findWorkbenchAssessmentForOrganization({
    organizationId,
    actorUserId: userId,
    assessmentId,
    database,
  });

  const resolvedThreadId =
    threadId === null
      ? await openThread({ organizationId, userId, database })
      : await assertThreadOwnedByAuthor({
          threadId,
          organizationId,
          userId,
          database,
        });

  const minted = await mintAssessmentChatAccessToken({
    threadId: resolvedThreadId,
    assessmentId,
    organizationId,
    userId,
    accessSecret: env.BETTER_AUTH_SECRET,
  });

  return {
    threadId: resolvedThreadId,
    wsUrl: toChatSocketUrl(env.NEXT_PUBLIC_API_URL),
    token: minted.token,
  };
}

// /////////////////////////////////////////////
/* Helpers — thread resolution */
// /////////////////////////////////////////////

type OpenThreadInput = {
  organizationId: string;
  userId: string;
  database: DbOrTransaction;
};

/** Create an empty thread the first `user_message` will rename, returning its id. */
async function openThread({
  organizationId,
  userId,
  database,
}: OpenThreadInput): Promise<string> {
  const [row] = await database
    .insert(copilotThread)
    .values({
      organizationId,
      createdByUserId: userId,
      title: RECRUITER_CHAT_DEFAULT_THREAD_TITLE,
    })
    .returning({ id: copilotThread.id });
  if (row === undefined) throw new AssessmentChatThreadNotFoundError();
  return row.id;
}

type AssertThreadOwnedByAuthorInput = {
  threadId: string;
  organizationId: string;
  userId: string;
  database: DbOrTransaction;
};

// The token is scoped to the thread; a thread from another org or author must never
// mint one, so ownership is re-checked against the row, not the claim.
/** Confirm a thread belongs to this org and was started by this user, returning its id. */
async function assertThreadOwnedByAuthor({
  threadId,
  organizationId,
  userId,
  database,
}: AssertThreadOwnedByAuthorInput): Promise<string> {
  const [row] = await database
    .select({ id: copilotThread.id })
    .from(copilotThread)
    .where(
      and(
        eq(copilotThread.id, threadId),
        eq(copilotThread.organizationId, organizationId),
        eq(copilotThread.createdByUserId, userId),
      ),
    )
    .limit(1);
  if (row === undefined) throw new AssessmentChatThreadNotFoundError();
  return row.id;
}
