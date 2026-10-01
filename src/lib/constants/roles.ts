import {
  RoleCandidateFilterKey,
  RoleCategory,
  RoleStatus,
} from "@/lib/enums/roles";
import { StatusTone } from "@/lib/enums/status";
import type { RoleCategoryKeywords } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Longest role name accepted, in characters. */
export const ROLE_NAME_MAX_CHARACTERS = 80;

/** Longest role description accepted, in characters. */
export const ROLE_DESCRIPTION_MAX_CHARACTERS = 500;

/** Path segment under one role's page that its assessments' editors nest beneath. */
export const ROLE_ASSESSMENTS_PATH_SEGMENT = "assessments";

/** Path segment under a role's assessments where a new one is set up. */
export const ROLE_ASSESSMENT_NEW_PATH_SEGMENT = "new";

/** Display copy for each role category. */
export const ROLE_CATEGORY_LABELS: Record<RoleCategory, string> = {
  [RoleCategory.Engineering]: "Engineering",
  [RoleCategory.Design]: "Design",
  [RoleCategory.Product]: "Product",
  [RoleCategory.Data]: "Data",
  [RoleCategory.Sales]: "Sales",
  [RoleCategory.Marketing]: "Marketing",
  [RoleCategory.Operations]: "Operations",
  [RoleCategory.CustomerSupport]: "Customer support",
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
    category: RoleCategory.CustomerSupport,
    keywords: [
      "support",
      "customer service",
      "customer care",
      "customer experience",
      "cx",
      "helpdesk",
      "help desk",
      "service desk",
      "call center",
      "contact center",
    ],
  },
  {
    category: RoleCategory.Operations,
    keywords: [
      "operations",
      "ops",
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

/** Colour of each role status. */
export const ROLE_STATUS_TONES: Record<RoleStatus, StatusTone> = {
  [RoleStatus.Open]: StatusTone.Green,
  [RoleStatus.Closed]: StatusTone.Purple,
};

/** Qualifier keys the role filter box parses, in the order they are written back out. */
export const ROLE_CANDIDATE_FILTER_KEYS: readonly RoleCandidateFilterKey[] = Object.values(RoleCandidateFilterKey);
