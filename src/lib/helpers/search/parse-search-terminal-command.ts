import { SEARCH_TERMINAL_FACET_FLAGS } from "@/lib/constants/search-terminal";
import {
  SearchIntentFacet,
  SearchTerminalCommand,
  TerminalInputKind,
} from "@/lib/enums/search-terminal";
import type { SearchTerminalInput } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Resolve a bare or double-dashed flag name back to the facet it names. */
function toFacet(flag: string): SearchIntentFacet | null {
  const normalized = flag.startsWith("--") ? flag : `--${flag}`;

  const match = Object.entries(SEARCH_TERMINAL_FACET_FLAGS).find(
    ([, value]) => value === normalized,
  );
  return match ? (match[0] as SearchIntentFacet) : null;
}

/** Read a 1-based ordinal, rejecting anything that is not purely a number. */
function toOrdinal(argument: string): number | null {
  if (!/^\d+$/.test(argument)) return null;

  const ordinal = Number(argument);
  return ordinal > 0 ? ordinal : null;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A verb is only a command when its whole argument shape matches. Otherwise the
// line falls through to a search, which is what keeps "open source rust
// developer" and "help me find a staff engineer" working as queries.
/** Resolve one line of prompt input into a command or a search. */
export function parseSearchTerminalCommand(raw: string): SearchTerminalInput {
  const trimmed = raw.trim();
  const asQuery: SearchTerminalInput = {
    kind: TerminalInputKind.Query,
    query: trimmed,
  };

  const separator = trimmed.indexOf(" ");
  const verb = (
    separator === -1 ? trimmed : trimmed.slice(0, separator)
  ).toLowerCase();
  const argument = separator === -1 ? "" : trimmed.slice(separator + 1).trim();

  if (verb === SearchTerminalCommand.Clear && argument.length === 0) {
    return {
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Clear },
    };
  }

  if (verb === SearchTerminalCommand.Help && argument.length === 0) {
    return {
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Help },
    };
  }

  if (verb === SearchTerminalCommand.Open || verb === SearchTerminalCommand.Close) {
    const ordinal = toOrdinal(argument);
    if (ordinal === null) return asQuery;

    return {
      kind: TerminalInputKind.Command,
      action:
        verb === SearchTerminalCommand.Open
          ? { command: SearchTerminalCommand.Open, ordinal }
          : { command: SearchTerminalCommand.Close, ordinal },
    };
  }

  if (verb === SearchTerminalCommand.Drop) {
    const equals = argument.indexOf("=");
    if (equals === -1) return asQuery;

    const facet = toFacet(argument.slice(0, equals).trim());
    const value = argument.slice(equals + 1).trim();
    if (facet === null || value.length === 0) return asQuery;

    return {
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Drop, drop: { facet, value } },
    };
  }

  return asQuery;
}
