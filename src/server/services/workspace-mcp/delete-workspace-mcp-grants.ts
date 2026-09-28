import { and, eq, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { DbOrTransaction } from "@/server/db/client";
import {
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceMcpGrantScope = {
  organizationId: string;
  userId: string;
  /** Narrows the purge to one MCP host; omitted, every host the member connected goes. */
  clientId?: string;
};

type DeleteWorkspaceMcpGrantsInput = WorkspaceMcpGrantScope & {
  database: DbOrTransaction;
};

// The grant columns the consent and both token tables share.
type GrantColumns = {
  clientId: AnyPgColumn;
  userId: AnyPgColumn;
  referenceId: AnyPgColumn;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toGrantFilter(
  columns: GrantColumns,
  { organizationId, userId, clientId }: WorkspaceMcpGrantScope,
): SQL | undefined {
  return and(
    eq(columns.referenceId, organizationId),
    eq(columns.userId, userId),
    clientId === undefined ? undefined : eq(columns.clientId, clientId),
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// No permission check: callers decide who may cut a grant and run this inside
// their own transaction. Live JWTs die with the consent, since the MCP server
// re-reads it on every request; the tokens go so nothing can mint a new one.
/** Delete a member's MCP consents and the tokens issued under them, for one host or all. */
export async function deleteWorkspaceMcpGrants({
  database,
  ...grant
}: DeleteWorkspaceMcpGrantsInput): Promise<void> {
  await database
    .delete(oauthAccessToken)
    .where(toGrantFilter(oauthAccessToken, grant));
  await database
    .delete(oauthRefreshToken)
    .where(toGrantFilter(oauthRefreshToken, grant));
  await database.delete(oauthConsent).where(toGrantFilter(oauthConsent, grant));
}
