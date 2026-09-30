"use client";

import { useEffect, useState } from "react";
import { highlightCode } from "@/lib/helpers/code-highlighting/highlight-code";
import type {
  HighlightCodeInput,
  HighlightedLine,
} from "@/lib/types/code-highlighting";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HighlightResult = HighlightCodeInput & {
  lines: HighlightedLine[];
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The result remembers the source it was made from, so text that has moved on
// (a streaming fence) is never drawn with an older block's colours.
/** Highlighted lines for source text, or null until they are ready. */
export function useHighlightedCode({
  code,
  language,
}: HighlightCodeInput): HighlightedLine[] | null {
  const [result, setResult] = useState<HighlightResult | null>(null);

  // The external system is the lazily loaded highlighter and its grammars.
  useEffect(() => {
    let isCurrent = true;
    void highlightCode({ code, language }).then((lines) => {
      if (isCurrent) setResult({ code, language, lines });
    });
    return () => {
      isCurrent = false;
    };
  }, [code, language]);

  if (result === null || result.code !== code || result.language !== language) {
    return null;
  }
  return result.lines;
}
