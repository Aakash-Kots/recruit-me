import { MessageRole } from "@/lib/enums/ai";
import type { CompletionMessage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The model classifies and nothing more. Every string written to a claim row
// comes from the skill row, so a bare list cannot become invented prose.
const SKILL_CLASSIFICATION_RUBRIC = [
  "You label the entries of a resume's skills section by what kind of thing each one is, and by whether a candidate's public engineering history could ever confirm they have it.",
  "",
  "The only evidence available is public GitHub repositories and their names and topics, the programming languages measured in them, and authored commits with their dates and messages.",
  "",
  "claimType:",
  "- technology — a language, framework, library, database, or tool",
  "- domain — a problem area such as payments, security, or distributed systems",
  "- role_seniority — a title or level",
  "- ownership — a responsibility such as mentoring or leading",
  "- scale — a magnitude",
  "- outcome — a result",
  "",
  "verifiability, judged for a bare listing with no supporting context:",
  "- verifiable — the language or tool would show up directly in repositories or commits. Go, PostgreSQL, React, Kubernetes.",
  "- partially_verifiable — repository names, topics, or commit messages could hint at it without settling it. Distributed systems, payments, machine learning.",
  "- not_verifiable — no repository or commit could ever show it. Agile, leadership, communication, stakeholder management, mentoring.",
  "",
  "Return every skill you are given, exactly once, with its name copied unchanged. Do not add, merge, rename, or reorder skills.",
].join("\n");

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Build the two-turn prompt that labels a candidate's listed skills. */
export function buildSkillClassificationMessages(
  skillNames: string[],
): CompletionMessage[] {
  return [
    { role: MessageRole.System, content: SKILL_CLASSIFICATION_RUBRIC },
    {
      role: MessageRole.User,
      content: `Classify these ${skillNames.length} skills:\n\n${skillNames.map((name) => `- ${name}`).join("\n")}`,
    },
  ];
}
