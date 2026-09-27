import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentDetailSection,
  type AssessmentView,
  type BriefView,
} from "@/lib/enums/assessments";
import { CandidatePersonSearchParam } from "@/lib/enums/candidates";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVAL_PARAM,
} from "@/lib/constants/assessments";
import {
  COPILOT_FOCUS_PARAM,
  COPILOT_FOCUS_PARAM_PREFIX,
} from "@/lib/constants/copilot";
import {
  OrgAssessmentsTab,
  type OrgCandidatesTab,
  OrgSection,
  type OrgSettingsTab,
} from "@/lib/enums/organizations";
import type { RoleView } from "@/lib/enums/roles";
import { AppRoute } from "@/lib/enums/routes";
import type { CopilotEntityRef } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildOrgRouteInput = {
  slug: string;
  /** Omitted for the workspace overview. */
  section?: OrgSection;
};

type BuildOrgSettingsTabRouteInput = {
  slug: string;
  section: OrgSection.Settings;
  tab: OrgSettingsTab;
};

type BuildOrgAssessmentsTabRouteInput = {
  slug: string;
  section: OrgSection.Assessments;
  tab: OrgAssessmentsTab;
};

type BuildOrgCandidatesTabRouteInput = {
  slug: string;
  section: OrgSection.Candidates;
  tab: OrgCandidatesTab;
};

// A union so each section only accepts its own tabs.
type BuildOrgTabRouteInput =
  | BuildOrgSettingsTabRouteInput
  | BuildOrgAssessmentsTabRouteInput
  | BuildOrgCandidatesTabRouteInput;

type BuildOrgRoleRouteInput = {
  slug: string;
  roleId: string;
  /** Omitted for the board, which is the role's own page. */
  view?: RoleView;
};

type BuildOrgLeadRouteInput = {
  slug: string;
  leadId: string;
};

type BuildOrgCandidateRouteInput = {
  slug: string;
  candidateProfileId: string;
  /** Omitted to open whichever assessment the page picks first. */
  assessmentId?: string;
};

type BuildOrgBriefRouteInput = {
  slug: string;
  briefId: string;
  /** Omitted for the editor, which is the brief's own page. */
  view?: BriefView;
};

type BuildOrgAssessmentRouteInput = {
  slug: string;
  assessmentId: string;
  /** Omitted for the detail page, which is the assessment's own page. */
  view?: AssessmentView;
};

type BuildOrgAssessmentEvalRouteInput = {
  slug: string;
  assessmentId: string;
  eval: AssessmentEval;
};

type BuildCopilotRouteInput = {
  slug: string;
  /** Entities to pin on the composer; omitted or empty for a bare new chat. */
  focus?: readonly CopilotEntityRef[];
};

type BuildCopilotThreadRouteInput = {
  slug: string;
  threadId: string;
};

type BuildOrgJoinRouteInput = {
  token: string;
};

type BuildOrgInvitationRouteInput = {
  invitationId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The path of one workspace page. */
export function buildOrgRoute({ slug, section }: BuildOrgRouteInput): string {
  const root = `${AppRoute.OrgRoot}/${encodeURIComponent(slug)}`;
  return section === undefined ? root : `${root}/${section}`;
}

/** The path of one tab of a tabbed workspace section; the section's own path is its first tab. */
export function buildOrgTabRoute({
  slug,
  section,
  tab,
}: BuildOrgTabRouteInput): string {
  return `${buildOrgRoute({ slug, section })}/${tab}`;
}

/** The path of one role's board, or one of its nested views. */
export function buildOrgRoleRoute({
  slug,
  roleId,
  view,
}: BuildOrgRoleRouteInput): string {
  const board = `${buildOrgRoute({ slug, section: OrgSection.Roles })}/${encodeURIComponent(roleId)}`;
  return view === undefined ? board : `${board}/${view}`;
}

// Leads sit beside roles rather than under one, so a lead keeps its URL
// when its role's stages are rewritten around it.
/** The path of one lead's page. */
export function buildOrgLeadRoute({
  slug,
  leadId,
}: BuildOrgLeadRouteInput): string {
  return `${buildOrgRoute({ slug, section: OrgSection.Leads })}/${encodeURIComponent(leadId)}`;
}

/** The path of one tracked candidate's page, optionally opened on one of their assessments. */
export function buildOrgCandidateRoute({
  slug,
  candidateProfileId,
  assessmentId,
}: BuildOrgCandidateRouteInput): string {
  const person = `${buildOrgRoute({ slug, section: OrgSection.Candidates })}/${encodeURIComponent(candidateProfileId)}`;
  if (assessmentId === undefined) return person;
  const params = new URLSearchParams({
    [CandidatePersonSearchParam.Assessment]: assessmentId,
  });
  return `${person}?${params.toString()}`;
}

/** The path of one assessment brief's editor, or one of its nested views, under the Briefs tab. */
export function buildOrgBriefRoute({
  slug,
  briefId,
  view,
}: BuildOrgBriefRouteInput): string {
  const briefsRoute = buildOrgTabRoute({
    slug,
    section: OrgSection.Assessments,
    tab: OrgAssessmentsTab.Briefs,
  });
  const editor = `${briefsRoute}/${encodeURIComponent(briefId)}`;
  return view === undefined ? editor : `${editor}/${view}`;
}

/** The path of one assessment's business detail page, or one of its nested views. */
export function buildOrgAssessmentRoute({
  slug,
  assessmentId,
  view,
}: BuildOrgAssessmentRouteInput): string {
  const detail = `${buildOrgRoute({ slug, section: OrgSection.Assessments })}/${encodeURIComponent(assessmentId)}`;
  return view === undefined ? detail : `${detail}/${view}`;
}

/** The path of an assessment's detail page with one eval's sheet open. */
export function buildOrgAssessmentEvalRoute({
  slug,
  assessmentId,
  eval: assessmentEval,
}: BuildOrgAssessmentEvalRouteInput): string {
  const params = new URLSearchParams({
    [ASSESSMENT_DETAIL_SECTION_PARAM]: AssessmentDetailSection.Evals,
    [ASSESSMENT_EVAL_PARAM]: assessmentEval,
  });
  return `${buildOrgAssessmentRoute({ slug, assessmentId })}?${params.toString()}`;
}

// Built by hand rather than through URLSearchParams so the link stays readable as
// `?focus=A:<id>,P:<id>`; the ids are encoded, the `:` and `,` separators are not.
/** The path of a new copilot chat, optionally with entities pinned to its composer. */
export function buildCopilotRoute({
  slug,
  focus = [],
}: BuildCopilotRouteInput): string {
  const page = buildOrgRoute({ slug, section: OrgSection.Copilot });
  if (focus.length === 0) return page;
  const refs = focus
    .map((ref) => `${COPILOT_FOCUS_PARAM_PREFIX[ref.kind]}:${encodeURIComponent(ref.id)}`)
    .join(",");
  return `${page}?${COPILOT_FOCUS_PARAM}=${refs}`;
}

/** The path of one saved copilot thread. */
export function buildCopilotThreadRoute({
  slug,
  threadId,
}: BuildCopilotThreadRouteInput): string {
  return `${buildOrgRoute({ slug, section: OrgSection.Copilot })}/${encodeURIComponent(threadId)}`;
}

/** The path an open join link points at. */
export function buildOrgJoinRoute({ token }: BuildOrgJoinRouteInput): string {
  return `${AppRoute.OrgJoin}/${encodeURIComponent(token)}`;
}

/** The path an email-bound invitation points at. */
export function buildOrgInvitationRoute({
  invitationId,
}: BuildOrgInvitationRouteInput): string {
  return `${AppRoute.OrgInvitations}/${encodeURIComponent(invitationId)}`;
}
