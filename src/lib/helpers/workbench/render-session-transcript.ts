import {
  WORKBENCH_PROMPT_SCORE_ASSISTANT_CHAR_TIERS,
  WORKBENCH_PROMPT_SCORE_PROMPT_MAX_CHARS,
  WORKBENCH_PROMPT_SCORE_TRANSCRIPT_MAX_CHARS,
} from "@/lib/constants/workbench";
import { AgentMessageRole } from "@/lib/enums/workbench";
import type {
  PromptScoreTranscriptEntry,
  RenderSessionTranscriptInput,
  ScorableWorkbenchPrompt,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Keep the head and tail of a long text, saying how much was cut between them. */
function clampText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const half = Math.floor(maxChars / 2);
  const omitted = text.length - maxChars;
  return `${text.slice(0, half)}\n…[${omitted} characters omitted]…\n${text.slice(-half)}`;
}

/** A gap in whole seconds, or "none" when nothing preceded the prompt. */
function renderGapSeconds(ms: number | null): string {
  return ms === null ? "none" : String(Math.round(ms / 1000));
}

/** The numbered block the judge cites back, timing on the tag, text inside. */
function renderPromptBlock(prompt: ScorableWorkbenchPrompt): string {
  return [
    `<prompt number="${prompt.promptNumber}" seconds_since_previous_prompt="${renderGapSeconds(prompt.msSincePreviousPrompt)}" seconds_since_agent_finished="${renderGapSeconds(prompt.msSincePreviousTurnEnd)}">`,
    clampText(prompt.text, WORKBENCH_PROMPT_SCORE_PROMPT_MAX_CHARS),
    "</prompt>",
  ].join("\n");
}

/** One non-prompt row as a role-prefixed line, or nothing once the cap is zero. */
function renderContextLine(
  entry: PromptScoreTranscriptEntry,
  assistantMaxChars: number,
): string | null {
  if (assistantMaxChars === 0) return null;
  const text =
    entry.role === AgentMessageRole.Assistant
      ? clampText(entry.text, assistantMaxChars)
      : entry.text;
  return `${entry.role}: ${text}`;
}

/** Render one session oldest-first, with scorable prompts as numbered blocks. */
export function renderSessionTranscript({
  transcript,
  prompts,
  assistantMaxChars,
}: RenderSessionTranscriptInput): string {
  const promptsByOrdinal = new Map(
    prompts.map((prompt) => [prompt.ordinal, prompt]),
  );

  return [...transcript]
    .sort((a, b) => a.ordinal - b.ordinal)
    .flatMap((entry) => {
      const prompt = promptsByOrdinal.get(entry.ordinal);
      if (prompt !== undefined) return [renderPromptBlock(prompt)];
      const line = renderContextLine(entry, assistantMaxChars);
      return line === null ? [] : [line];
    })
    .join("\n");
}

// The prompts are never cut: they are what is being scored. The agent's side
// shrinks tier by tier until the whole session fits one request.
/** The largest render of a session that fits the judge's transcript budget. */
export function renderSessionTranscriptWithinBudget(
  input: Omit<RenderSessionTranscriptInput, "assistantMaxChars">,
): string {
  const renders = WORKBENCH_PROMPT_SCORE_ASSISTANT_CHAR_TIERS.map(
    (assistantMaxChars) =>
      renderSessionTranscript({ ...input, assistantMaxChars }),
  );
  return (
    renders.find(
      (render) => render.length <= WORKBENCH_PROMPT_SCORE_TRANSCRIPT_MAX_CHARS,
    ) ?? renders[renders.length - 1]!
  );
}
