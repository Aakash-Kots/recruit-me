import {
  PipelineLeadFilterKey,
  PipelineLeadSort,
  PipelineLeadsView,
  PipelineRole,
  PipelineStageKind,
  PipelineStatus,
} from "@/lib/enums/pipelines";
import { StatusTone } from "@/lib/enums/status";
import type {
  DefaultPipelineStage,
  PipelineRoleKeywords,
} from "@/lib/types/pipelines";
import type { StatePillTone } from "@/lib/types/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A recognisable default rather than an empty board: a workspace that has to
// invent its own process before it can shortlist anybody never shortlists.
/** The stages every new pipeline is created with, in order. */
export const DEFAULT_PIPELINE_STAGES: readonly DefaultPipelineStage[] = [
  { name: "Sourced", kind: PipelineStageKind.Sourced },
  { name: "Intro call", kind: PipelineStageKind.Call },
  { name: "Take-home", kind: PipelineStageKind.Assessment },
  { name: "Final call", kind: PipelineStageKind.Call },
  { name: "Offer", kind: PipelineStageKind.Offer },
];

// Spaced rather than contiguous so a stage can be dropped between two others
// without rewriting every row that follows it.
/** The gap left between two adjacent stage positions. */
export const PIPELINE_STAGE_POSITION_STEP = 1000;

/** Longest pipeline name accepted, in characters. */
export const PIPELINE_NAME_MAX_CHARACTERS = 80;

/** Longest pipeline description accepted, in characters. */
export const PIPELINE_DESCRIPTION_MAX_CHARACTERS = 500;

/** Longest stage name accepted, in characters. */
export const PIPELINE_STAGE_NAME_MAX_CHARACTERS = 40;

// A board is read across, so a process nobody could scan is a process nobody
// will keep current.
/** Most stages one pipeline may hold. */
export const PIPELINE_STAGE_MAX_COUNT = 20;

/** Display copy for each stage kind. */
export const PIPELINE_STAGE_KIND_LABELS: Record<PipelineStageKind, string> = {
  [PipelineStageKind.Sourced]: "Sourced",
  [PipelineStageKind.Screening]: "Screening",
  [PipelineStageKind.Call]: "Call",
  [PipelineStageKind.Assessment]: "Assessment",
  [PipelineStageKind.Offer]: "Offer",
  [PipelineStageKind.Custom]: "Custom",
};

/** Display copy for each pipeline role. */
export const PIPELINE_ROLE_LABELS: Record<PipelineRole, string> = {
  [PipelineRole.Engineering]: "Engineering",
  [PipelineRole.Design]: "Design",
  [PipelineRole.Product]: "Product",
  [PipelineRole.Data]: "Data",
  [PipelineRole.Sales]: "Sales",
  [PipelineRole.Marketing]: "Marketing",
  [PipelineRole.Operations]: "Operations",
  [PipelineRole.People]: "People",
  [PipelineRole.General]: "General",
};

/** Public path holding one `<role>.webp` avatar per pipeline role. */
export const PIPELINE_ROLE_AVATAR_DIRECTORY = "/avatars/roles";

// Checked in order, first match wins: engineering leads so a data or ML engineer
// reads as engineering, and design precedes product so a product designer is design.
/** Name keywords that mark a pipeline as each role; general is whatever matches none. */
export const PIPELINE_ROLE_KEYWORDS: readonly PipelineRoleKeywords[] = [
  {
    role: PipelineRole.Engineering,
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
    role: PipelineRole.Design,
    keywords: ["designer", "design", "ux", "ui", "illustrator", "creative"],
  },
  {
    role: PipelineRole.Data,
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
    role: PipelineRole.Product,
    keywords: ["product", "pm", "cpo"],
  },
  {
    role: PipelineRole.Sales,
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
    role: PipelineRole.Marketing,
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
    role: PipelineRole.People,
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
    role: PipelineRole.Operations,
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

/** Display copy for each pipeline status. */
export const PIPELINE_STATUS_LABELS: Record<PipelineStatus, string> = {
  [PipelineStatus.Open]: "Open",
  [PipelineStatus.Closed]: "Closed",
};

/** Colour of each pipeline status; pill-safe, since the pipeline page heads with it. */
export const PIPELINE_STATUS_TONES: Record<PipelineStatus, StatePillTone> = {
  [PipelineStatus.Open]: StatusTone.Green,
  [PipelineStatus.Closed]: StatusTone.Purple,
};

/** Display copy for each way the List view can order leads. */
export const PIPELINE_LEAD_SORT_LABELS: Record<PipelineLeadSort, string> = {
  [PipelineLeadSort.DaysInStage]: "Days in stage",
  [PipelineLeadSort.Name]: "Name A–Z",
  [PipelineLeadSort.StageOrder]: "Stage order",
};

/** Display copy for each pipeline leads view. */
export const PIPELINE_LEADS_VIEW_LABELS: Record<PipelineLeadsView, string> = {
  [PipelineLeadsView.List]: "List",
  [PipelineLeadsView.Board]: "Board",
};

/** Qualifier keys the pipeline filter box parses, in the order they are written back out. */
export const PIPELINE_LEAD_FILTER_KEYS: readonly PipelineLeadFilterKey[] = Object.values(PipelineLeadFilterKey);
