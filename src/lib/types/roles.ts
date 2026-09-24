import type {
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleLeadsView,
  RoleCategory,
  RoleStageKind,
  RoleStatus,
} from "@/lib/enums/roles";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { BoardLead } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The words in a role name that mark it as one category. */
export type RoleCategoryKeywords = {
  category: RoleCategory;
  keywords: readonly string[];
};

/** One stage of the process every new role starts with. */
export type DefaultRoleStage = {
  name: string;
  kind: RoleStageKind;
};

/** One stage as anything that renders a stage picker needs it. */
export type RoleStageSummary = {
  id: string;
  name: string;
  kind: RoleStageKind;
  position: number;
};

/** One role as the list page renders it. */
export type RoleSummary = {
  id: string;
  name: string;
  description: string | null;
  status: RoleStatus;
  category: RoleCategory;
  stageCount: number;
  /** Active leads only, because closed ones have left the board. */
  activeLeadCount: number;
  createdAt: Date;
};

// The count spans every status, not just active: a stage still holding a
// rejected lead cannot be deleted either, and the editor has to say so.
/** One stage in the editor, with what a delete would have to move. */
export type RoleSettingsStage = RoleStageSummary & {
  leadCount: number;
};

/** Everything the settings page edits. */
export type RoleSettings = {
  role: RoleSummary;
  stages: RoleSettingsStage[];
};

/** One board column: a stage and the active leads standing in it. */
export type BoardStage = RoleStageSummary & {
  leads: BoardLead[];
};

/** The board as one payload, so the page renders from a single read. */
export type RoleBoard = {
  role: RoleSummary;
  stages: BoardStage[];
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

/** One row of a role's List view: a lead with where its stage sits in the role. */
export type RoleLeadRow = {
  lead: BoardLead;
  stage: RoleStageSummary;
  /** 1-based ordinal in the role's stage order, not the gapped DB position. */
  stageIndex: number;
  stageCount: number;
};

/** The view, filter box query and sort a role page holds in its URL. */
export type RoleLeadsUrlState = {
  view: RoleLeadsView;
  query: string;
  sort: RoleLeadSort;
};

/** Raw search param values for a role page, before defaults are applied. */
export type RoleLeadsRawSearchParams = {
  view: string | undefined;
  stage: string | undefined;
  lang: string | undefined;
  query: string | undefined;
  sort: string | undefined;
};

/** Input to narrow a board's leads to those a parsed filter query matches. */
export type FilterBoardStagesInput = {
  stages: BoardStage[];
  filter: ParsedFilterQuery<RoleLeadFilterKey>;
};

/** Input to flatten a board into sorted List view rows. */
export type ListRoleLeadRowsInput = {
  stages: BoardStage[];
  sort: RoleLeadSort;
};
