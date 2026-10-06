import type { CopilotToolName } from "@/lib/enums/copilot";
import type {
  OAuthDecision,
  WorkspaceMcpToolCallStatus,
} from "@/lib/enums/workspace-mcp";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What an OAuth continue or consent call resolves to: where to go next, or why not. */
export type OAuthRedirectResponse = {
  data: { url: string } | null;
  error: { message?: string } | null;
};

/** One answer on an OAuth connection page and the call that submits it. */
export type FollowOAuthRedirectInput = {
  decision: OAuthDecision;
  request: () => Promise<OAuthRedirectResponse>;
};

/** An OAuth connection page's in-flight answer, last error, and how to submit one. */
export type OAuthRedirectState = {
  pendingDecision: OAuthDecision | null;
  errorMessage: string | null;
  followOAuthRedirect: (input: FollowOAuthRedirectInput) => Promise<void>;
};

// Listed rather than derived from the copilot's Read set, so a new copilot read
// tool reaches founders' agents only once it has MCP copy of its own.
/** The copilot read tools the workspace MCP serves. */
export type WorkspaceMcpToolName = Extract<
  CopilotToolName,
  | CopilotToolName.SearchWorkspace
  | CopilotToolName.ListRoles
  | CopilotToolName.GetRole
  | CopilotToolName.GetRoleCandidate
  | CopilotToolName.ListRoleAssessments
  | CopilotToolName.GetRoleAssessment
  | CopilotToolName.ListCandidates
  | CopilotToolName.GetCandidate
  | CopilotToolName.GetCandidateResume
  | CopilotToolName.ListAssessments
  | CopilotToolName.Compare
  | CopilotToolName.GetAssessmentOverview
  | CopilotToolName.ListCommits
  | CopilotToolName.GetPullRequests
  | CopilotToolName.ListTurns
  | CopilotToolName.GetWindow
  | CopilotToolName.ListChanges
  | CopilotToolName.ListPrompts
  | CopilotToolName.ListAgentSessions
  | CopilotToolName.GetTranscriptWindow
  | CopilotToolName.ListTerminalCommands
  | CopilotToolName.ResolveEvidence
  | CopilotToolName.SearchActivity
>;

/** The member, workspace and client a verified MCP access token acts for. */
export type WorkspaceMcpActor = {
  userId: string;
  organizationId: string;
  organizationSlug: string;
  clientId: string;
};

/** The token claims a grant is re-checked against on every MCP request. */
export type ResolveWorkspaceMcpGrantInput = {
  userId: string;
  organizationId: string;
  clientId: string;
};

/** One MCP host a member connected to a workspace, as the Connected apps settings page lists it. */
export type WorkspaceMcpConnection = {
  consentId: string;
  clientId: string;
  /** Null when the client registered without a name or has been disabled. */
  clientName: string | null;
  userId: string;
  memberName: string;
  memberEmail: string;
  memberImage: string | null;
  connectedAt: Date;
  /** The newest tool call this client made for this member, or null before the first. */
  lastUsedAt: Date | null;
};

/** One tool call as the workspace MCP access log records it. */
export type RecordWorkspaceMcpToolCallInput = {
  actor: WorkspaceMcpActor;
  toolName: WorkspaceMcpToolName;
  subjectIds: string[];
  status: WorkspaceMcpToolCallStatus;
  errorCode: string | null;
  resultChars: number;
  durationMs: number;
};
