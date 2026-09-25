import {
  COPILOT_DEFAULT_THREAD_TITLE,
  COPILOT_WS_PATH,
} from "@/lib/constants/copilot";
import { CopilotThreadAccess } from "@/lib/enums/copilot";
import { CopilotThreadNotFoundError } from "@/lib/errors/copilot";
import { mintCopilotAccessToken } from "@/lib/helpers/copilot/copilot-access-token";
import type { CopilotAccess } from "@/lib/types/copilot";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotThread } from "@/server/db/schema";
import { resolveCopilotThreadAccess } from "@/server/services/copilot/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintCopilotAccessServiceInput = {
  userId: string;
  organizationId: string;
  /** Null opens a fresh thread and returns its id; otherwise the socket attaches here. */
  threadId: string | null;
  database?: DbOrTransaction;
};

type OpenThreadInput = {
  organizationId: string;
  userId: string;
  database: DbOrTransaction;
};

type ResolvedThread = {
  threadId: string;
  access: CopilotThreadAccess;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The client never learns the Hono base directly; it is rewritten from the same
// public URL the app already reads, so a socket needs no new env var.
/** Rewrite the public API base to a ws(s) URL and append the copilot socket path. */
function toCopilotSocketUrl(apiBaseUrl: string): string {
  const url = new URL(COPILOT_WS_PATH, apiBaseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

/** Create an empty thread the first `user_message` will title, owned by its author. */
async function openThread({
  organizationId,
  userId,
  database,
}: OpenThreadInput): Promise<ResolvedThread> {
  await assertOrganizationMember({ organizationId, userId, database });
  const [row] = await database
    .insert(copilotThread)
    .values({
      organizationId,
      createdByUserId: userId,
      title: COPILOT_DEFAULT_THREAD_TITLE,
    })
    .returning({ id: copilotThread.id });
  if (row === undefined) throw new CopilotThreadNotFoundError();
  return { threadId: row.id, access: CopilotThreadAccess.Author };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The client calls this with a null thread only on its first send, so an unused
// "New chat" never leaves an empty thread behind; message rows stay the socket's to write.
/** Authorize a member for one thread, creating it when new, and mint its socket token. */
export async function mintCopilotAccess({
  userId,
  organizationId,
  threadId,
  database = db,
}: MintCopilotAccessServiceInput): Promise<CopilotAccess> {
  const resolved =
    threadId === null
      ? await openThread({ organizationId, userId, database })
      : {
          threadId,
          access: await resolveCopilotThreadAccess({
            organizationId,
            userId,
            threadId,
            database,
          }),
        };

  const minted = await mintCopilotAccessToken({
    threadId: resolved.threadId,
    organizationId,
    userId,
    access: resolved.access,
    accessSecret: env.BETTER_AUTH_SECRET,
  });

  return {
    threadId: resolved.threadId,
    wsUrl: toCopilotSocketUrl(env.NEXT_PUBLIC_API_URL),
    token: minted.token,
  };
}
