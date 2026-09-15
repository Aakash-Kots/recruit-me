"use client";

import { X } from "@phosphor-icons/react";
import Link from "next/link";
import { SEARCH_TERMINAL_FACET_FLAGS } from "@/lib/constants/search-terminal";
import { cn } from "@/lib/helpers/common/cn";
import { buildIntentTokens } from "@/lib/helpers/search/build-intent-tokens";
import type { SearchIntentDrop } from "@/lib/schemas";
import type {
  SearchIntentToken,
  TerminalIntentLine,
} from "@/lib/types/search-terminal";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchIntentRowProps = {
  line: TerminalIntentLine;
  drops: SearchIntentDrop[];
  searchRoute: string;
};

type SearchIntentTokenLinkProps = {
  token: SearchIntentToken;
};

type SearchIntentHintsProps = {
  softSignals: string[];
  claimsToVerify: string[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The label keeps the real flag syntax, so reading a token teaches `drop`.
function SearchIntentTokenLink({ token }: SearchIntentTokenLinkProps) {
  const link = (
    <Link
      href={token.removeHref}
      aria-label={`Remove filter ${token.label}`}
      className={cn(
        "focus-visible:ring-ring/50 inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm border px-1.5 font-mono text-xs outline-none transition-colors focus-visible:ring-[3px]",
        token.isApplied
          ? "border-border bg-muted text-foreground hover:bg-muted/70"
          : "border-border text-muted-foreground hover:text-foreground border-dashed",
      )}
    >
      <span>
        <b className="font-semibold">{SEARCH_TERMINAL_FACET_FLAGS[token.facet]}=</b>
        {token.value}
      </span>
      <X aria-hidden className="size-3" />
    </Link>
  );

  if (token.isApplied) return link;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent>Parsed, but not applied to results yet</TooltipContent>
    </Tooltip>
  );
}

// Prose rather than tokens: dropping a preference would not change who comes back.
function SearchIntentHints({
  softSignals,
  claimsToVerify,
}: SearchIntentHintsProps) {
  if (softSignals.length === 0 && claimsToVerify.length === 0) return null;

  return (
    <p className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {softSignals.length > 0 ? (
        <span>
          <b className="text-foreground font-medium">Looking for</b>{" "}
          {softSignals.join(", ")}
        </span>
      ) : null}
      {claimsToVerify.length > 0 ? (
        <span>
          <b className="text-foreground font-medium">Verifying</b>{" "}
          {claimsToVerify.join(", ")}
        </span>
      ) : null}
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** How the query was understood: removable filter tokens, the semantic query, and the hints. */
export function SearchIntentRow({
  line,
  drops,
  searchRoute,
}: SearchIntentRowProps) {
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
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
        <span className="text-muted-foreground">Understood as</span>
        {tokens.map((token) => (
          <SearchIntentTokenLink key={token.label} token={token} />
        ))}
        <span className="text-muted-foreground text-pretty">
          {line.intent.semanticQuery}
          {line.isCached ? " · cached" : ""}
        </span>
      </div>

      {/* A filter the recruiter believes is narrowing results, but isn't, is worth saying. */}
      {unappliedFlags.length > 0 ? (
        <p className="text-muted-foreground text-xs text-pretty">
          <span className="font-mono">{unappliedFlags.join(" ")}</span> parsed
          but not applied — no profile records either yet.
        </p>
      ) : null}

      <SearchIntentHints
        softSignals={line.intent.softSignals}
        claimsToVerify={line.intent.claimsToVerify}
      />
    </div>
  );
}
