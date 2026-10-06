import { env } from "@/env";
import {
  WORKSPACE_MCP_CANDIDATE_TEXT_TOOLS,
  WORKSPACE_MCP_UNTRUSTED_CONTENT_NOTICE,
} from "@/lib/constants/workspace-mcp";
import { AssessmentDetailSection } from "@/lib/enums/assessments";
import { CopilotEntityKind, CopilotToolName } from "@/lib/enums/copilot";
import {
  buildOrgAssessmentRoute,
  buildOrgAssessmentSectionRoute,
  buildOrgCandidateRoute,
  buildOrgRoleAssessmentRoute,
  buildOrgRoleCandidateRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { WorkspaceMcpToolName } from "@/lib/types/workspace-mcp";
import type { WorkspaceMcpResultInput } from "../../types/workspace-mcp";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A bare array has nowhere to hang `appUrl` or the untrusted-content notice, so
// array results travel under this key instead.
const ARRAY_RESULT_KEY = "items";

/** Where each row-listing tool keeps its rows, so each row gets its own link. */
const ROW_COLLECTION_KEY: Partial<Record<WorkspaceMcpToolName, string>> = {
  [CopilotToolName.SearchWorkspace]: "matches",
  [CopilotToolName.ListRoles]: ARRAY_RESULT_KEY,
  [CopilotToolName.ListRoleAssessments]: ARRAY_RESULT_KEY,
  [CopilotToolName.ListCandidates]: "candidates",
  [CopilotToolName.ListAssessments]: "assessments",
};

/** The answer-board card each evidence tool's records are read on. */
const EVIDENCE_TOOL_SECTION: Partial<
  Record<
    WorkspaceMcpToolName,
    AssessmentDetailSection.Delivered | AssessmentDetailSection.WorkingWithAi
  >
> = {
  [CopilotToolName.ListCommits]: AssessmentDetailSection.Delivered,
  [CopilotToolName.GetPullRequests]: AssessmentDetailSection.Delivered,
  [CopilotToolName.ListTurns]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.GetWindow]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.ListChanges]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.ListPrompts]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.ListAgentSessions]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.GetTranscriptWindow]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.ListTerminalCommands]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.ResolveEvidence]: AssessmentDetailSection.WorkingWithAi,
  [CopilotToolName.SearchActivity]: AssessmentDetailSection.WorkingWithAi,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a value is a plain JSON object rather than an array or scalar. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A record's field when it is a string, otherwise null. */
function readString(
  record: Record<string, unknown>,
  key: string,
): string | null {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

/** The app path a search match opens; role assessment matches carry no role id to build one. */
function searchMatchPath(
  slug: string,
  match: Record<string, unknown>,
): string | null {
  const id = readString(match, "id");
  if (id === null) return null;
  switch (match.kind) {
    case CopilotEntityKind.Assessment:
      return buildOrgAssessmentRoute({ slug, assessmentId: id });
    case CopilotEntityKind.Candidate:
      return buildOrgCandidateRoute({ slug, candidateProfileId: id });
    case CopilotEntityKind.Role:
      return buildOrgRoleRoute({ slug, roleId: id });
    case CopilotEntityKind.RoleCandidate:
      return buildOrgRoleCandidateRoute({ slug, roleCandidateId: id });
    default:
      return null;
  }
}

/** The app path one row of a row-listing tool opens. */
function rowPath(
  toolName: WorkspaceMcpToolName,
  slug: string,
  row: Record<string, unknown>,
): string | null {
  const roleId = readString(row, "roleId");
  const roleAssessmentId = readString(row, "roleAssessmentId");
  const candidateProfileId = readString(row, "candidateProfileId");
  const assessmentId = readString(row, "assessmentId");
  switch (toolName) {
    case CopilotToolName.SearchWorkspace:
      return searchMatchPath(slug, row);
    case CopilotToolName.ListRoles:
      return roleId === null ? null : buildOrgRoleRoute({ slug, roleId });
    case CopilotToolName.ListRoleAssessments:
      return roleId === null || roleAssessmentId === null
        ? null
        : buildOrgRoleAssessmentRoute({ slug, roleId, roleAssessmentId });
    case CopilotToolName.ListCandidates:
      return candidateProfileId === null
        ? null
        : buildOrgCandidateRoute({ slug, candidateProfileId });
    case CopilotToolName.ListAssessments:
      return assessmentId === null
        ? null
        : buildOrgAssessmentRoute({ slug, assessmentId });
    default:
      return null;
  }
}

/** The app path a single-record tool's whole result opens, or null when it has none. */
function resultPath({
  toolName,
  input,
  result,
  organizationSlug: slug,
}: WorkspaceMcpResultInput): string | null {
  const assessmentId = readString(input, "assessmentId");
  const section = EVIDENCE_TOOL_SECTION[toolName];
  if (section !== undefined) {
    return assessmentId === null
      ? null
      : buildOrgAssessmentSectionRoute({ slug, assessmentId, section });
  }
  const candidateProfileId = readString(input, "candidateProfileId");
  const roleId =
    readString(input, "roleId") ??
    (isPlainRecord(result) ? readString(result, "roleId") : null);
  const roleCandidateId = readString(input, "roleCandidateId");
  const roleAssessmentId = readString(input, "roleAssessmentId");
  switch (toolName) {
    case CopilotToolName.GetCandidate:
    case CopilotToolName.GetCandidateResume:
      return candidateProfileId === null
        ? null
        : buildOrgCandidateRoute({ slug, candidateProfileId });
    case CopilotToolName.GetRole:
      return roleId === null ? null : buildOrgRoleRoute({ slug, roleId });
    case CopilotToolName.GetRoleCandidate:
      return roleCandidateId === null
        ? null
        : buildOrgRoleCandidateRoute({ slug, roleCandidateId });
    case CopilotToolName.GetRoleAssessment:
      return roleId === null || roleAssessmentId === null
        ? null
        : buildOrgRoleAssessmentRoute({ slug, roleId, roleAssessmentId });
    case CopilotToolName.GetAssessmentOverview:
      return assessmentId === null
        ? null
        : buildOrgAssessmentRoute({ slug, assessmentId });
    default:
      return null;
  }
}

// Links are absolute so a founder can open them straight from their terminal, and
// row tools link each row because the agent quotes rows, not the list.
/** A tool result as the workspace MCP returns it: app links and any untrusted-content notice attached. */
export function shapeWorkspaceMcpResult(
  input: WorkspaceMcpResultInput,
): Record<string, unknown> {
  const { toolName, result, organizationSlug } = input;
  const toAppUrl = (path: string | null): string | null =>
    path === null ? null : new URL(path, env.FRONTEND_URL).toString();

  const body = Array.isArray(result)
    ? { [ARRAY_RESULT_KEY]: result }
    : isPlainRecord(result)
      ? result
      : { value: result };

  const collectionKey = ROW_COLLECTION_KEY[toolName];
  const rows = collectionKey === undefined ? undefined : body[collectionKey];
  const linked =
    collectionKey !== undefined && Array.isArray(rows)
      ? {
          ...body,
          [collectionKey]: rows.map((row: unknown) =>
            isPlainRecord(row)
              ? {
                  ...row,
                  appUrl: toAppUrl(rowPath(toolName, organizationSlug, row)),
                }
              : row,
          ),
        }
      : body;

  const path = resultPath({ ...input, result: body });
  return {
    ...linked,
    ...(path === null ? {} : { appUrl: toAppUrl(path) }),
    ...(WORKSPACE_MCP_CANDIDATE_TEXT_TOOLS.has(toolName)
      ? { untrustedContentNotice: WORKSPACE_MCP_UNTRUSTED_CONTENT_NOTICE }
      : {}),
  };
}
