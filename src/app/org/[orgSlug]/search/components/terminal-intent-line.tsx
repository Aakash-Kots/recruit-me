"use client";

import Link from "next/link";
import { buildIntentTokens } from "@/lib/helpers/search/build-intent-tokens";
import type { SearchIntentDrop } from "@/lib/schemas";
import type { TerminalIntentLine as IntentLine } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminalIntentLineProps = {
  line: IntentLine;
  drops: SearchIntentDrop[];
  searchRoute: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Flags rather than pills: a rounded badge inside a monospace line breaks both
// the idiom and the character grid the columns below it depend on.
/** The parsed intent, rendered as the removable flags of the command that ran. */
export function TerminalIntentLine({
  line,
  drops,
  searchRoute,
}: TerminalIntentLineProps) {
  const tokens = buildIntentTokens({
    intent: line.intent,
    rawQuery: line.rawQuery,
    drops,
    searchRoute,
  });
  const unappliedFlags = tokens
    .filter((token) => !token.isApplied)
    .map((token) => token.label);

  return (
    <div className="flex flex-col gap-0.5">
      {tokens.length > 0 ? (
        <p className="flex flex-wrap items-baseline gap-x-[1ch]">
          <span className="text-muted-foreground">search</span>
          {tokens.map((token) => (
            <Link
              key={token.label}
              href={token.removeHref}
              // Removing a filter is a navigation, not a mutation, which is what
              // keeps the corrected search shareable in its own right.
              aria-label={`Remove filter ${token.label}`}
              className="hover:text-muted-foreground cursor-pointer decoration-dotted underline-offset-4 hover:line-through focus-visible:line-through"
            >
              {token.label}
            </Link>
          ))}
        </p>
      ) : null}

      <p className="text-muted-foreground text-pretty">
        understood as: {line.intent.semanticQuery}
        {line.isCached ? " · cached" : ""}
      </p>

      {/* Shown rather than hidden: a filter the recruiter believes is narrowing
          results, but which reaches no WHERE clause, is worth correcting. */}
      {unappliedFlags.length > 0 ? (
        <p className="text-muted-foreground text-pretty">
          note: {unappliedFlags.join(" ")} parsed but not applied — no profile
          records either yet.
        </p>
      ) : null}
    </div>
  );
}
