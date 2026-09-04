import { MessageRole } from "@/lib/enums/ai";
import type { CompletionMessage } from "@/lib/types/ai";
import type {
  ResumeAnalysisEducationInput,
  ResumeAnalysisExperienceInput,
  ResumeAnalysisPromptInput,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ANALYSIS_RULES = [
  "Be concrete and specific. \"Add metrics\" helps no one; \"the settlement-time line states no before-and-after — give the prior duration\" does. Every suggestion names the exact text it is about.",
  "Quote verbatim. sourceQuote is a span copied character-for-character from the resume, so the editor can find and replace it. Off the experience section, or when the fix is structural, leave it null.",
  "Anchor to the right place. experienceNumber is the number on the <experience> block a suggestion is about, and null for skills, education, or the resume as a whole.",
  "Never invent facts. suggestedText rephrases what the candidate wrote or asks them to supply a specific missing detail — it never fabricates a metric, employer, or date. When you cannot rewrite honestly, leave suggestedText null and say what to add in recommendation.",
  "Rank by impact. severity is high when the issue costs the candidate a callback (a vague headline, a wall of duties with no outcomes), low when it is polish. Do not flag everything as high.",
  "Prefer fewer, sharper suggestions over an exhaustive list. A reader acts on five good ones and ignores twenty.",
] as const;

const ANALYSIS_RUBRIC = [
  "You are a senior technical recruiter reviewing an engineer's resume for how well it will read to hiring managers and to a candidate-search system.",
  "",
  "You return an overall assessment and a list of concrete, actionable suggestions. Each suggestion is later shown beside the exact field it talks about and can be applied with one click, so it must be precise enough to act on without more context.",
  "",
  "What a strong engineering resume does: leads each role with outcomes over duties, quantifies impact where honestly possible, names specific technologies rather than categories, and states clear date ranges. What weakens one: vague responsibilities, unmeasured claims, buzzword skill lists, and missing dates.",
  "",
  "Rules:",
  ...ANALYSIS_RULES.map((rule, index) => `${index + 1}. ${rule}`),
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Render a start/end pair as one human-readable range, or "no dates". */
function toDateRange(startedOn: string | null, endedOn: string | null): string {
  if (startedOn === null && endedOn === null) return "no dates given";
  return `${startedOn ?? "unknown"} to ${endedOn ?? "present"}`;
}

/** Render one numbered experience block the model anchors suggestions to. */
function toExperienceBlock(
  experience: ResumeAnalysisExperienceInput,
  index: number,
): string {
  const lines = [
    `<experience number="${index + 1}">`,
    `Title: ${experience.title}`,
    `Company: ${experience.companyName}`,
    `Dates: ${toDateRange(experience.startedOn, experience.endedOn)}${
      experience.isCurrent ? " (current)" : ""
    }`,
    `Description: ${experience.description ?? "(none)"}`,
    "</experience>",
  ];
  return lines.join("\n");
}

/** Render one education entry as a single readable line. */
function toEducationLine(entry: ResumeAnalysisEducationInput): string {
  const credential = [entry.credential, entry.fieldOfStudy]
    .filter((part) => part !== null && part.length > 0)
    .join(", ");
  const dates = toDateRange(entry.startedOn, entry.endedOn);
  return `- ${entry.institution}${credential ? ` — ${credential}` : ""} (${dates})`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Build the two-turn analysis prompt. Experiences are numbered so a suggestion's
 * experienceNumber grounds back to the row at the same position on the caller.
 */
export function buildResumeAnalysisMessages(
  input: ResumeAnalysisPromptInput,
): CompletionMessage[] {
  const experiences =
    input.experiences.length > 0
      ? input.experiences.map(toExperienceBlock).join("\n\n")
      : "(no experience entries)";
  const skills =
    input.skills.length > 0 ? input.skills.join(", ") : "(no skills listed)";
  const education =
    input.education.length > 0
      ? input.education.map(toEducationLine).join("\n")
      : "(no education listed)";
  const rawText =
    input.extractedText === null
      ? ""
      : `\n\nFor reference, the resume's raw text:\n${input.extractedText}`;

  return [
    { role: MessageRole.System, content: ANALYSIS_RUBRIC },
    {
      role: MessageRole.User,
      content: `Review this resume.\n\nExperience:\n${experiences}\n\nSkills: ${skills}\n\nEducation:\n${education}${rawText}`,
    },
  ];
}
