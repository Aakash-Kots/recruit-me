import { ArrowSquareOut } from "@phosphor-icons/react/ssr";
import { highlightCode } from "@/lib/helpers/code-highlighting/highlight-code";
import { resolveLanguageFromPath } from "@/lib/helpers/code-highlighting/resolve-code-language";
import type { CodeLinesEvalCitationView } from "@/lib/types/assessment-evals";
import { HighlightedCode } from "@/shared-components/highlighted-code";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GitHubLinkProps = {
  href: string | null;
  label: string;
};

type HighlightedCodeBlockProps = {
  code: string;
  language: string;
};

type CodeEvidenceProps = {
  href: string | null;
  path: string;
  /** Where in the file: a hunk header, or a line range. */
  locator: string;
  quote: string;
};

type CodeLinesEvidenceProps = {
  citation: CodeLinesEvalCitationView;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Without a repository there is nowhere to link, so the line is left out.
/** A quiet external link to the cited code or commit on GitHub. */
export function GitHubLink({ href, label }: GitHubLinkProps) {
  if (href === null) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-muted-foreground hover:text-foreground inline-flex w-fit cursor-pointer items-center gap-1 text-xs font-medium transition-colors"
    >
      {label}
      <ArrowSquareOut aria-hidden className="size-3" />
    </a>
  );
}

// Unclamped, unlike the old inline list: the pane is where a reviewer reads the code.
/** A block of code highlighted on the server, wrapping long lines. */
export async function HighlightedCodeBlock({
  code,
  language,
}: HighlightedCodeBlockProps) {
  const lines = await highlightCode({ code, language });

  return (
    <pre className="bg-muted rounded-lg p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
      <code>
        <HighlightedCode lines={lines} />
      </code>
    </pre>
  );
}

/** A cited code quote, highlighted on the server, under its path and place in the file. */
export function CodeEvidence({
  href,
  path,
  locator,
  quote,
}: CodeEvidenceProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="font-mono text-xs break-all">
        {path} <span className="text-muted-foreground">{locator}</span>
      </p>
      <HighlightedCodeBlock
        code={quote}
        language={resolveLanguageFromPath(path)}
      />
      <GitHubLink href={href} label="Open on GitHub" />
    </div>
  );
}

/** A line-range code citation, located as `L3` or `L3–L9`. */
export function CodeLinesEvidence({ citation }: CodeLinesEvidenceProps) {
  return (
    <CodeEvidence
      href={citation.href}
      path={citation.path}
      locator={
        citation.startLine === citation.endLine
          ? `L${citation.startLine}`
          : `L${citation.startLine}–L${citation.endLine}`
      }
      quote={citation.quote}
    />
  );
}
