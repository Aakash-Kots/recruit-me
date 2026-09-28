import { and, arrayContains, desc, eq, max } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { WorkspaceMcpScope } from "@/lib/enums/workspace-mcp";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { WorkspaceMcpConnection } from "@/lib/types/workspace-mcp";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  member,
  oauthClient,
  oauthConsent,
  user,
  workspaceMcpToolCall,
} from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListWorkspaceMcpConnectionsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toGrantKey(userId: string | null, clientId: string): string {
  return `${userId}:${clientId}`;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Members see their own connections; managers see everyone's. The member join
// hides grants of people who have left, which the MCP server already refuses.
/** The MCP hosts connected to a workspace, newest first, with when each last made a call. */
export async function listWorkspaceMcpConnections({
  organizationId,
  actorUserId,
  database = db,
}: ListWorkspaceMcpConnectionsInput): Promise<WorkspaceMcpConnection[]> {
  const actor = await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  const isManager = ORGANIZATION_MANAGER_ROLES.includes(
    toOrganizationRole(actor.role),
  );

  const [consents, lastCalls] = await Promise.all([
    database
      .select({
        consentId: oauthConsent.id,
        clientId: oauthConsent.clientId,
        clientName: oauthClient.name,
        clientDisabled: oauthClient.disabled,
        userId: user.id,
        memberName: user.name,
        memberEmail: user.email,
        memberImage: user.image,
        connectedAt: oauthConsent.createdAt,
      })
      .from(oauthConsent)
      .innerJoin(user, eq(user.id, oauthConsent.userId))
      .innerJoin(
        member,
        and(
          eq(member.userId, oauthConsent.userId),
          eq(member.organizationId, organizationId),
        ),
      )
      .leftJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(
        and(
          eq(oauthConsent.referenceId, organizationId),
          arrayContains(oauthConsent.scopes, [WorkspaceMcpScope.Read]),
          isManager ? undefined : eq(oauthConsent.userId, actorUserId),
        ),
      )
      .orderBy(desc(oauthConsent.createdAt)),
    database
      .select({
        userId: workspaceMcpToolCall.userId,
        clientId: workspaceMcpToolCall.clientId,
        lastUsedAt: max(workspaceMcpToolCall.createdAt),
      })
      .from(workspaceMcpToolCall)
      .where(
        and(
          eq(workspaceMcpToolCall.organizationId, organizationId),
          isManager ? undefined : eq(workspaceMcpToolCall.userId, actorUserId),
        ),
      )
      .groupBy(workspaceMcpToolCall.userId, workspaceMcpToolCall.clientId),
  ]);

  const lastUsedByGrant = new Map(
    lastCalls.map((call) => [
      toGrantKey(call.userId, call.clientId),
      call.lastUsedAt,
    ]),
  );

  return consents.map(({ clientDisabled, clientName, ...consent }) => ({
    ...consent,
    clientName: clientDisabled ? null : clientName,
    lastUsedAt:
      lastUsedByGrant.get(toGrantKey(consent.userId, consent.clientId)) ?? null,
  }));
}
