import type { AssessmentView } from "@/lib/enums/assessments";
import {
  OrgAssessmentsTab,
  type OrgCandidatesTab,
  OrgSection,
  type OrgSettingsTab,
} from "@/lib/enums/organizations";
import type { PipelineView } from "@/lib/enums/pipelines";
import { AppRoute } from "@/lib/enums/routes";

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

type BuildOrgPipelineRouteInput = {
  slug: string;
  pipelineId: string;
  /** Omitted for the board, which is the pipeline's own page. */
  view?: PipelineView;
};

type BuildOrgLeadRouteInput = {
  slug: string;
  leadId: string;
};

type BuildOrgBriefRouteInput = {
  slug: string;
  briefId: string;
};

type BuildOrgAssessmentRouteInput = {
  slug: string;
  assessmentId: string;
  /** Omitted for the detail page, which is the assessment's own page. */
  view?: AssessmentView;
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

/** The path of one pipeline's board, or one of its nested views. */
export function buildOrgPipelineRoute({
  slug,
  pipelineId,
  view,
}: BuildOrgPipelineRouteInput): string {
  const board = `${buildOrgRoute({ slug, section: OrgSection.Pipelines })}/${encodeURIComponent(pipelineId)}`;
  return view === undefined ? board : `${board}/${view}`;
}

// Leads sit beside pipelines rather than under one, so a lead keeps its URL
// when its pipeline's stages are rewritten around it.
/** The path of one lead's page. */
export function buildOrgLeadRoute({
  slug,
  leadId,
}: BuildOrgLeadRouteInput): string {
  return `${buildOrgRoute({ slug, section: OrgSection.Leads })}/${encodeURIComponent(leadId)}`;
}

/** The path of one assessment brief's editor, under the Assessments section's Briefs tab. */
export function buildOrgBriefRoute({
  slug,
  briefId,
}: BuildOrgBriefRouteInput): string {
  const briefsRoute = buildOrgTabRoute({
    slug,
    section: OrgSection.Assessments,
    tab: OrgAssessmentsTab.Briefs,
  });
  return `${briefsRoute}/${encodeURIComponent(briefId)}`;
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
