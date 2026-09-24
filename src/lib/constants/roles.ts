import {
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleLeadsView,
  RoleCategory,
  RoleStageKind,
  RoleStatus,
} from "@/lib/enums/roles";
import { StatusTone } from "@/lib/enums/status";
import type {
  DefaultRoleStage,
  RoleCategoryKeywords,
} from "@/lib/types/roles";
import type { StatePillTone } from "@/lib/types/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A recognisable default rather than an empty board: a workspace that has to
// invent its own process before it can shortlist anybody never shortlists.
/** The stages every new role is created with, in order. */
export const DEFAULT_ROLE_STAGES: readonly DefaultRoleStage[] = [
  { name: "Sourced", kind: RoleStageKind.Sourced },
  { name: "Intro call", kind: RoleStageKind.Call },
  { name: "Take-home", kind: RoleStageKind.Assessment },
  { name: "Final call", kind: RoleStageKind.Call },
  { name: "Offer", kind: RoleStageKind.Offer },
];

// Spaced rather than contiguous so a stage can be dropped between two others
// without rewriting every row that follows it.
/** The gap left between two adjacent stage positions. */
export const ROLE_STAGE_POSITION_STEP = 1000;

/** Longest role name accepted, in characters. */
export const ROLE_NAME_MAX_CHARACTERS = 80;

/** Longest role description accepted, in characters. */
export const ROLE_DESCRIPTION_MAX_CHARACTERS = 500;

/** Longest stage name accepted, in characters. */
export const ROLE_STAGE_NAME_MAX_CHARACTERS = 40;

// A board is read across, so a process nobody could scan is a process nobody
// will keep current.
/** Most stages one role may hold. */
export const ROLE_STAGE_MAX_COUNT = 20;

/** Display copy for each stage kind. */
export const ROLE_STAGE_KIND_LABELS: Record<RoleStageKind, string> = {
  [RoleStageKind.Sourced]: "Sourced",
  [RoleStageKind.Screening]: "Screening",
  [RoleStageKind.Call]: "Call",
  [RoleStageKind.Assessment]: "Assessment",
  [RoleStageKind.Offer]: "Offer",
  [RoleStageKind.Custom]: "Custom",
};

/** Display copy for each role category. */
export const ROLE_CATEGORY_LABELS: Record<RoleCategory, string> = {
  [RoleCategory.Engineering]: "Engineering",
  [RoleCategory.Design]: "Design",
  [RoleCategory.Product]: "Product",
  [RoleCategory.Data]: "Data",
  [RoleCategory.Sales]: "Sales",
  [RoleCategory.Marketing]: "Marketing",
  [RoleCategory.Operations]: "Operations",
  [RoleCategory.People]: "People",
  [RoleCategory.General]: "General",
};

/** Public path holding one `<category>.webp` avatar per role category. */
export const ROLE_AVATAR_DIRECTORY = "/avatars/roles";

// Checked in order, first match wins: engineering leads so a data or ML engineer
// reads as engineering, and design precedes product so a product designer is design.
/** Name keywords that mark a role as each category; general is whatever matches none. */
export const ROLE_CATEGORY_KEYWORDS: readonly RoleCategoryKeywords[] = [
  {
    category: RoleCategory.Engineering,
    keywords: [
      "engineer",
      "engineering",
      "developer",
      "dev",
      "devops",
      "sre",
      "swe",
      "sde",
      "software",
      "programmer",
      "frontend",
      "front-end",
      "front end",
      "backend",
      "back-end",
      "back end",
      "fullstack",
      "full-stack",
      "full stack",
      "mobile",
      "ios",
      "android",
      "infrastructure",
      "infra",
      "platform",
      "qa",
      "security",
      "architect",
      "embedded",
      "firmware",
      "cto",
    ],
  },
  {
    category: RoleCategory.Design,
    keywords: ["designer", "design", "ux", "ui", "illustrator", "creative"],
  },
  {
    category: RoleCategory.Data,
    keywords: [
      "data",
      "analyst",
      "analytics",
      "scientist",
      "machine learning",
      "ml",
      "ai",
      "bi",
    ],
  },
  {
    category: RoleCategory.Product,
    keywords: ["product", "pm", "cpo"],
  },
  {
    category: RoleCategory.Sales,
    keywords: [
      "sales",
      "sdr",
      "bdr",
      "ae",
      "account executive",
      "account manager",
      "business development",
      "revenue",
    ],
  },
  {
    category: RoleCategory.Marketing,
    keywords: [
      "marketing",
      "marketer",
      "growth",
      "brand",
      "content",
      "seo",
      "copywriter",
      "social media",
      "communications",
    ],
  },
  {
    category: RoleCategory.People,
    keywords: [
      "recruiter",
      "recruiting",
      "recruitment",
      "talent",
      "hr",
      "human resources",
      "people",
    ],
  },
  {
    category: RoleCategory.Operations,
    keywords: [
      "operations",
      "ops",
      "support",
      "success",
      "customer",
      "finance",
      "accountant",
      "legal",
      "admin",
      "office manager",
      "chief of staff",
      "executive assistant",
    ],
  },
];

/** Display copy for each role status. */
export const ROLE_STATUS_LABELS: Record<RoleStatus, string> = {
  [RoleStatus.Open]: "Open",
  [RoleStatus.Closed]: "Closed",
};

/** Colour of each role status; pill-safe, since the role page heads with it. */
export const ROLE_STATUS_TONES: Record<RoleStatus, StatePillTone> = {
  [RoleStatus.Open]: StatusTone.Green,
  [RoleStatus.Closed]: StatusTone.Purple,
};

/** Display copy for each way the List view can order leads. */
export const ROLE_LEAD_SORT_LABELS: Record<RoleLeadSort, string> = {
  [RoleLeadSort.DaysInStage]: "Days in stage",
  [RoleLeadSort.Name]: "Name A–Z",
  [RoleLeadSort.StageOrder]: "Stage order",
};

/** Display copy for each role leads view. */
export const ROLE_LEADS_VIEW_LABELS: Record<RoleLeadsView, string> = {
  [RoleLeadsView.List]: "List",
  [RoleLeadsView.Board]: "Board",
};

/** Qualifier keys the role filter box parses, in the order they are written back out. */
export const ROLE_LEAD_FILTER_KEYS: readonly RoleLeadFilterKey[] = Object.values(RoleLeadFilterKey);
