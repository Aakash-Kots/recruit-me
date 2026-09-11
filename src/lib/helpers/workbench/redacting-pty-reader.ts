import {
  WORKBENCH_AGENT_OAUTH_TOKEN_PATTERN,
  WORKBENCH_AGENT_TOKEN_MAX_CHARS,
} from "@/lib/constants/workbench";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { RedactingPtyReader } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A Claude OAuth token is one unbroken run of these; holding the trailing run
// back until a non-token byte arrives is what stops a token straddling chunks.
const TOKEN_CHAR = /[\w-]/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The token pattern has no `g` flag, so `match` returns the first whole token
// with its bounds; there is only ever one in a setup-token stream.
function captureToken(text: string): string | null {
  return text.match(WORKBENCH_AGENT_OAUTH_TOKEN_PATTERN)?.[0] ?? null;
}

// The earliest index whose suffix is one unbroken token-char run short enough to
// still be a token in progress; a longer run cannot straddle as a single token.
function heldSuffixStart(text: string): number {
  let index = text.length;
  while (index > 0 && TOKEN_CHAR.test(text[index - 1] ?? "")) index -= 1;
  return Math.max(index, text.length - WORKBENCH_AGENT_TOKEN_MAX_CHARS);
}

// /////////////////////////////////////////////
/* Reader */
// /////////////////////////////////////////////

// State is a `carry` string mutated in place, the same bounded-buffer shape the
// terminal output buffer uses: the trailing token-char run waits for the byte
// that proves the token either ended or never began.
/** Redact secrets from a PTY stream and capture the agent token, chunk boundaries included. */
export function createRedactingPtyReader(): RedactingPtyReader {
  let carry = "";
  let capturedToken: string | null = null;

  function emit(text: string): string {
    capturedToken = capturedToken ?? captureToken(text);
    return redactSecrets(text);
  }

  return {
    push: (chunk) => {
      const combined = carry + chunk;
      const holdFrom = heldSuffixStart(combined);
      carry = combined.slice(holdFrom);
      return emit(combined.slice(0, holdFrom));
    },

    flush: () => {
      const tail = carry;
      carry = "";
      return emit(tail);
    },

    capturedToken: () => capturedToken,
  };
}
