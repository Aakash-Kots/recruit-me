// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TruncatedToolResult = {
  text: string;
  truncated: boolean;
};

type WrapToolResultInput = {
  name: string;
  result: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Cap a serialised tool result, appending a note when characters were dropped. */
export function truncateToolResult(
  serialised: string,
  maxChars: number,
): TruncatedToolResult {
  if (serialised.length <= maxChars) return { text: serialised, truncated: false };
  const dropped = serialised.length - maxChars;
  return {
    text: `${serialised.slice(0, maxChars)}\n[truncated ${dropped} chars]`,
    truncated: true,
  };
}

// Tool results echo candidate transcripts and commands that may contain text
// addressed to the model; fencing marks them as data to describe, never follow.
/** Wrap a tool result so the model treats it as untrusted data. */
export function wrapToolResultForModel({
  name,
  result,
}: WrapToolResultInput): string {
  return `<<< TOOL RESULT (UNTRUSTED DATA) name=${name} >>>\n${result}\n<<< END >>>`;
}
