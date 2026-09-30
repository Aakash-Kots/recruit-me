"use client";

import { useHighlightedCode } from "@/hooks/use-highlighted-code";
import { resolveLanguageFromFence } from "@/lib/helpers/code-highlighting/resolve-code-language";
import { HighlightedCode } from "@/shared-components/highlighted-code";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkdownCodeBlockProps = {
  code: string;
  /** The fence's info string, e.g. `ts`; null when the fence named none. */
  fence: string | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Plain text until the grammar arrives, in the same box, so only colour changes.
/** A fenced Markdown code block, syntax-highlighted by its fence language. */
export function MarkdownCodeBlock({ code, fence }: MarkdownCodeBlockProps) {
  const lines = useHighlightedCode({
    code,
    language: resolveLanguageFromFence(fence ?? ""),
  });

  return (
    <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs">
      <code>{lines === null ? code : <HighlightedCode lines={lines} />}</code>
    </pre>
  );
}
