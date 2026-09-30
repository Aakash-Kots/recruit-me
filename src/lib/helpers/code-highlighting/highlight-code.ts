import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { type BundledLanguage, bundledLanguages } from "shiki/langs";
import {
  BLOCK_COMMENT_CONTEXT,
  BLOCK_COMMENT_LANGUAGES,
  KISMET_SYNTAX_THEME,
  KISMET_SYNTAX_THEME_NAME,
} from "@/lib/constants/code-highlighting";
import type {
  HighlightCodeInput,
  HighlightedLine,
} from "@/lib/types/code-highlighting";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One highlighter per process (or tab), created on first use. The JavaScript regex
// engine keeps Oniguruma's wasm out of both the server and browser bundles.
let highlighter: Promise<HighlighterCore> | null = null;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isBundledLanguage(language: string): language is BundledLanguage {
  return language in bundledLanguages;
}

/** Source split into lines of coloured runs, each coloured with a `--cm-*` palette variable. */
export async function highlightCode({
  code,
  language,
}: HighlightCodeInput): Promise<HighlightedLine[]> {
  if (!isBundledLanguage(language)) {
    return code
      .split("\n")
      .map((line) => [{ content: line, color: undefined }]);
  }

  highlighter ??= createHighlighterCore({
    themes: [KISMET_SYNTAX_THEME],
    langs: [],
    // Pinned below ES2024: JavaScriptCore (Safari, Bun) mis-tokenises TSX with `v`-flag
    // regexes, running whole lines together; ES2018 matches Oniguruma in both engines.
    engine: createJavaScriptRegexEngine({ target: "ES2018" }),
  });
  const loaded = await highlighter;
  await loaded.loadLanguage(bundledLanguages[language]);

  // A quote cut from the middle of a JSDoc block opens on ` * …`; read cold, the
  // grammar would colour its prose as code.
  const startsInsideBlockComment =
    BLOCK_COMMENT_LANGUAGES.has(language) && code.trimStart().startsWith("*");
  const { tokens } = loaded.codeToTokens(code, {
    lang: language,
    theme: KISMET_SYNTAX_THEME_NAME,
    grammarContextCode: startsInsideBlockComment
      ? BLOCK_COMMENT_CONTEXT
      : undefined,
  });
  return tokens.map((line) =>
    line.map((token) => ({ content: token.content, color: token.color })),
  );
}
