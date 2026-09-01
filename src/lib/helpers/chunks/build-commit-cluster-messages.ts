import { MessageRole } from "@/lib/enums/ai";
import { formatCommitQuarter } from "@/lib/helpers/chunks/format-commit-quarter";
import type { CompletionMessage } from "@/lib/types/ai";
import type { CommitClusterPromptSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUMMARY_RULES = [
  "Describe what the work accomplished, not what the commits say. \"Added idempotency keys so settlement retries stop double-charging\" is useful; \"various fixes and refactors\" is not, and neither is a restatement of the commit list.",
  "Keep every concrete technology, library, protocol, service, and subsystem name exactly as it is written. Recruiters search these literally, so gRPC must survive as gRPC and never become \"an RPC framework\".",
  "Ignore boilerplate. Ticket ids, conventional-commit prefixes, merge commits, dependency bumps, and formatting passes carry no signal — do not let their volume shape the summary.",
  "Claim only what the messages support. Never infer team size, business impact, seniority, or a metric nobody wrote down.",
  "Two to four sentences of plain prose. No lists, no headings, no markdown, and no preamble.",
  "Do not restate the repository name, the quarter, or the commit count. They are already written above your summary.",
] as const;

/**
 * The synthesis contract, held byte-identical across every call so the prompt is
 * versioned as one artifact rather than drifting per call site.
 */
const COMMIT_CLUSTER_RUBRIC = [
  "You summarize one repository's commit history over a single calendar quarter into prose a technical recruiter can read.",
  "",
  "Your summary is embedded and searched directly, and it is shown to recruiters verbatim. Raw commit messages embed poorly — they are terse, repetitive, and full of ticket ids — so a summary that merely paraphrases them is worse than useless: it describes a commit style rather than a body of work.",
  "",
  "Rules:",
  ...SUMMARY_RULES.map((rule, index) => `${index + 1}. ${rule}`),
  "",
  "If the messages are too sparse or too generic to say anything specific, say plainly and briefly what area of the codebase was touched. Do not pad, and do not invent.",
].join("\n");

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Build the two-turn synthesis prompt for one cluster. The rubric is a stable
 * system turn and the window's commit messages are the only thing that varies.
 */
export function buildCommitClusterMessages(
  cluster: CommitClusterPromptSource,
): CompletionMessage[] {
  const messages = cluster.messages
    .map((commit) => `<commit>\n${commit.message}\n</commit>`)
    .join("\n");
  const languages =
    cluster.languages.length > 0
      ? ` The repository is written in ${cluster.languages.join(", ")}.`
      : "";

  return [
    { role: MessageRole.System, content: COMMIT_CLUSTER_RUBRIC },
    {
      role: MessageRole.User,
      content: `Repository ${cluster.ownerLogin}/${cluster.name}, ${formatCommitQuarter(cluster.windowKey)}. The candidate authored ${cluster.commitCount} commits in this window.${languages}\n\nThe ${cluster.messages.length} most recent of those commit messages:\n\n${messages}`,
    },
  ];
}
