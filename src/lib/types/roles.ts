import type {
  RoleCandidatesTab,
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleCategory,
  RoleStatus,
} from "@/lib/enums/roles";
import type { LeadStatus } from "@/lib/enums/leads";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { LeadCandidateSummary } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The words in a role name that mark it as one category. */
export type RoleCategoryKeywords = {
  category: RoleCategory;
  keywords: readonly string[];
};

/** One role as the list page renders it. */
export type RoleSummary = {
  id: string;
  name: string;
  description: string | null;
  status: RoleStatus;
  category: RoleCategory;
  /** Active leads only, because a decided one is no longer being assessed. */
  activeLeadCount: number;
  createdAt: Date;
};

/** One candidate a role holds, with the decision and every assessment issued to them. */
export type RoleCandidate = {
  leadId: string;
  candidate: LeadCandidateSummary;
  /** Most common first, from the candidate's commit activity. */
  languages: string[];
  status: LeadStatus;
  /** Newest first. */
  assessments: AssessmentSummary[];
  createdAt: Date;
  updatedAt: Date;
};

/** A role page as one payload, so it renders from a single read. */
export type RoleCandidates = {
  role: RoleSummary;
  /** Every candidate whatever the decision, most recently added first. */
  candidates: RoleCandidate[];
};

/** One role as the search page's shortlist picker lists it. */
export type ShortlistRoleOption = {
  id: string;
  name: string;
};

// One object rather than three props, because it is drilled from the search
// shell down through the buffer and the card to the control that uses it.
/** Everything the shortlist control needs to put someone into a role. */
export type ShortlistContext = {
  organizationId: string;
  orgSlug: string;
  roles: ShortlistRoleOption[];
};

/** The decision tab, filter box query and sort a role page holds in its URL. */
export type RoleLeadsUrlState = {
  tab: RoleCandidatesTab;
  query: string;
  sort: RoleLeadSort;
};

/** Raw search param values for a role page, before defaults are applied. */
export type RoleLeadsRawSearchParams = {
  status: string | undefined;
  lang: string | undefined;
  query: string | undefined;
  sort: string | undefined;
};

/** Input to narrow and order a role's candidates for the page. */
export type FilterRoleCandidatesInput = {
  candidates: RoleCandidate[];
  filter: ParsedFilterQuery<RoleLeadFilterKey>;
  sort: RoleLeadSort;
};
