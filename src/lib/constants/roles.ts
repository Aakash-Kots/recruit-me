import {
  RoleCandidatesTab,
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleCategory,
  RoleStatus,
} from "@/lib/enums/roles";
import { LeadStatus } from "@/lib/enums/leads";
import { StatusTone } from "@/lib/enums/status";
import type { RoleCategoryKeywords } from "@/lib/types/roles";
import type { StatePillTone } from "@/lib/types/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Longest role name accepted, in characters. */
export const ROLE_NAME_MAX_CHARACTERS = 80;

/** Longest role description accepted, in characters. */
export const ROLE_DESCRIPTION_MAX_CHARACTERS = 500;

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

/** Display copy for each way a role page can order its candidates. */
export const ROLE_LEAD_SORT_LABELS: Record<RoleLeadSort, string> = {
  [RoleLeadSort.Added]: "Recently added",
  [RoleLeadSort.Name]: "Name A–Z",
};

/** Display copy for each decision tab on a role page, in the order they render. */
export const ROLE_CANDIDATES_TAB_LABELS: Record<RoleCandidatesTab, string> = {
  [RoleCandidatesTab.Active]: "Active",
  [RoleCandidatesTab.Hired]: "Hired",
  [RoleCandidatesTab.Rejected]: "Rejected",
  [RoleCandidatesTab.Withdrawn]: "Withdrawn",
  [RoleCandidatesTab.All]: "All",
};

/** The decision each tab on a role page narrows to; null shows every candidate. */
export const ROLE_CANDIDATES_TAB_STATUSES: Record<RoleCandidatesTab, LeadStatus | null> = {
  [RoleCandidatesTab.Active]: LeadStatus.Active,
  [RoleCandidatesTab.Hired]: LeadStatus.Hired,
  [RoleCandidatesTab.Rejected]: LeadStatus.Rejected,
  [RoleCandidatesTab.Withdrawn]: LeadStatus.Withdrawn,
  [RoleCandidatesTab.All]: null,
};

/** Qualifier keys the role filter box parses, in the order they are written back out. */
export const ROLE_LEAD_FILTER_KEYS: readonly RoleLeadFilterKey[] = Object.values(RoleLeadFilterKey);
