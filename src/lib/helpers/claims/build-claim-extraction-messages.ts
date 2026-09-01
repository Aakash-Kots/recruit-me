import { CLAIM_EXTRACTION_MAX_CLAIMS_PER_EXPERIENCE } from "@/lib/constants/claims";
import { MessageRole } from "@/lib/enums/ai";
import type { CompletionMessage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXTRACTION_RULES = [
  "One assertion per claim. Split every compound statement. \"Led a team of 6 building Go microservices on Kubernetes handling 5k rps\" is four claims: the team leadership, the Go, the Kubernetes, and the throughput. Each gets its own verdict, so bundling them buries whichever one the evidence supports.",
  "Label verifiability against the evidence listed below, not against how confident the candidate sounds. This is the field that decides whether a claim is adjudicated at all, and a wrong label manufactures a verdict out of nothing.",
  "Extract only what the text asserts. \"Worked with the data team\" is not a claim to Python. A bare skills mention is a weaker assertion than \"built Kafka consumers processing 2M events/day\"; keep that difference in the statement rather than flattening both to \"knows Kafka\".",
  "Quote verbatim. sourceQuote must be a span copied character-for-character out of the experience it belongs to. A quote that does not appear in the text is discarded, and the claim with it.",
  "Attribute correctly. experienceNumber is the number on the <experience> block the claim came from. Never merge two experiences into one claim.",
  `Emit at most ${CLAIM_EXTRACTION_MAX_CLAIMS_PER_EXPERIENCE} claims per experience. Prefer the specific and checkable over the generic.`,
] as const;

const EVIDENCE_SOURCES = [
  "Public GitHub repositories the candidate owns or contributed to, and their names and topics",
  "The programming languages measured in those repositories",
  "Authored commits, including their dates and messages",
] as const;

const VERIFIABILITY_GUIDE = [
  "verifiable — the evidence above could plausibly settle it. Language use, an open-sourced library, repository ownership, activity within a stated date range.",
  "partially_verifiable — the evidence can support it but never confirm it. Job titles and seniority (commit patterns hint, they do not prove a title), domain expertise inferred from repository names and commit messages.",
  "not_verifiable — no available source could ever speak to it. Team size, revenue impact, latency and throughput numbers, promotions, cost savings, internal tooling, anything behind a private repository or an NDA.",
] as const;

const WORKED_EXAMPLE = [
  "Input: Senior Backend Engineer, Acme Corp. \"Rebuilt the payments pipeline in Go, cutting settlement time from 4 hours to 12 minutes. Mentored 3 junior engineers. Open-sourced our rate-limiting library.\"",
  "",
  "Correct output, six claims:",
  "- role_seniority / Senior Backend Engineer / partially_verifiable — commit patterns hint at seniority, the title itself is unprovable",
  "- technology / Go / verifiable — checkable against languages and commits",
  "- domain / payments / partially_verifiable — repository names and commit messages may indicate it",
  "- outcome / settlement latency / not_verifiable — an internal metric nothing public could show",
  "- ownership / mentorship / not_verifiable — invisible in every available source",
  "- ownership / open-source library / verifiable — a public repository either exists or does not",
  "",
  "Note that two claims are strongly checkable, two are hints, and two are unknowable. Saying so is the point. Do not inflate the middle two, and do not label the last two verifiable because they sound impressive.",
] as const;

/**
 * The extraction contract, held byte-identical across every call so the prompt
 * is versioned as one artifact rather than drifting per call site.
 */
const CLAIM_EXTRACTION_RUBRIC = [
  "You decompose resume prose into atomic, individually checkable claims.",
  "",
  "Each claim you emit is later adjudicated on its own against a candidate's public engineering history. A claim that bundles two assertions receives one verdict for both. A claim that nothing could ever check receives a verdict that is simply false. Both are worse than emitting fewer claims.",
  "",
  "Rules:",
  ...EXTRACTION_RULES.map((rule, index) => `${index + 1}. ${rule}`),
  "",
  "The only evidence available to the adjudicator is:",
  ...EVIDENCE_SOURCES.map((source) => `- ${source}`),
  "",
  "Nothing else exists. No private repositories, no internal dashboards, no references, no employment records.",
  "",
  "Verifiability:",
  ...VERIFIABILITY_GUIDE.map((entry) => `- ${entry}`),
  "",
  WORKED_EXAMPLE.join("\n"),
].join("\n");

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Build the two-turn extraction prompt for one batch of experiences. The rubric
 * is a stable system turn and the batch is the only thing that varies.
 */
export function buildClaimExtractionMessages(
  sourceTexts: string[],
): CompletionMessage[] {
  const experiences = sourceTexts
    .map(
      (text, index) =>
        `<experience number="${index + 1}">\n${text}\n</experience>`,
    )
    .join("\n\n");

  return [
    { role: MessageRole.System, content: CLAIM_EXTRACTION_RUBRIC },
    {
      role: MessageRole.User,
      content: `Extract claims from the ${sourceTexts.length} experience(s) below.\n\n${experiences}`,
    },
  ];
}
