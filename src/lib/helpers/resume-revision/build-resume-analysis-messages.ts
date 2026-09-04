import { MessageRole } from "@/lib/enums/ai";
import type { CompletionMessage } from "@/lib/types/ai";
import type {
  ResumeAnalysisPromptInput,
  ResumeDocumentBlock,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ANALYSIS_RULES = [
  "Be concrete and specific. \"Add metrics\" helps no one; \"the settlement-time line states no before-and-after — give the prior duration\" does. Every suggestion names the exact text it is about.",
  "Name the block. blockKind is the part of the id before any \"#\", and entryNumber is the number after it — for id=\"experience-description#2\", blockKind is experience-description and entryNumber is 2. Blocks with no \"#\" take entryNumber null. Leave blockKind null only when the suggestion is about the resume as a whole.",
  "Quote verbatim, from inside that block. sourceQuote is a span copied character-for-character from the named block's text, so the editor can highlight it. When the suggestion is about the block as a whole, or about the resume as a whole, leave it null.",
  "Never invent facts. suggestedText rewrites the whole of the named block's text and nothing else — it never fabricates a metric, employer, or date. When you cannot rewrite honestly, leave suggestedText null and say what to add in recommendation.",
  "Rank by impact. severity is high when the issue costs the candidate a callback (a vague headline, a wall of duties with no outcomes), low when it is polish. Do not flag everything as high.",
  "Prefer fewer, sharper suggestions over an exhaustive list. A reader acts on five good ones and ignores twenty.",
] as const;

const ANALYSIS_RUBRIC = [
  "You are a senior technical recruiter reviewing an engineer's resume for how well it will read to hiring managers and to a candidate-search system.",
  "",
  "The resume is given to you as a list of <block> elements. Each block is one addressable run of text in the document the candidate is looking at, and its id is how you point at it. Your suggestions are drawn in the margin beside the block they name and can be applied with one click, so the block you name is literally where the comment appears.",
  "",
  "What a strong engineering resume does: leads each role with outcomes over duties, quantifies impact where honestly possible, names specific technologies rather than categories, and states clear date ranges. What weakens one: vague responsibilities, unmeasured claims, buzzword skill lists, and missing dates.",
  "",
  "Rules:",
  ...ANALYSIS_RULES.map((rule, index) => `${index + 1}. ${rule}`),
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Render one block as the addressable element the model names in a suggestion. */
function toBlockElement(block: ResumeDocumentBlock): string {
  return `<block id="${block.id}">${block.text}</block>`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Build the two-turn analysis prompt from the same blocks the document renders,
 * so a suggestion's stated block id is a position we can draw, never a guess.
 */
export function buildResumeAnalysisMessages(
  input: ResumeAnalysisPromptInput,
): CompletionMessage[] {
  const document =
    input.blocks.length > 0
      ? input.blocks.map(toBlockElement).join("\n")
      : "(this resume has no content yet)";
  const rawText =
    input.extractedText === null
      ? ""
      : `\n\nFor reference, the resume's raw text:\n${input.extractedText}`;

  return [
    { role: MessageRole.System, content: ANALYSIS_RUBRIC },
    {
      role: MessageRole.User,
      content: `Review this resume.\n\n${document}${rawText}`,
    },
  ];
}
