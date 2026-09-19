import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readTurnEnrichment } from "../transcript/read-turn-enrichment.ts";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

let dir = "";

function assistant(text: string, usage: Record<string, number>): string {
  return JSON.stringify({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text }], usage },
  });
}

async function writeTranscript(lines: readonly string[]): Promise<string> {
  const path = join(dir, "transcript.jsonl");
  await writeFile(path, `${lines.join("\n")}\n`);
  return path;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readTurnEnrichment", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "harness-enrich-"));
  });

  afterEach(() => {
    dir = "";
  });

  test("returns null when no path is given", async () => {
    expect(await readTurnEnrichment(undefined)).toBeNull();
  });

  test("sums usage and returns the intermediate replies of the last turn", async () => {
    const path = await writeTranscript([
      JSON.stringify({ type: "user", message: { role: "user", content: "go" } }),
      assistant("Let me look.", {
        input_tokens: 10,
        cache_read_input_tokens: 5,
        output_tokens: 20,
      }),
      assistant("Done.", { input_tokens: 3, output_tokens: 7 }),
    ]);

    const enrichment = await readTurnEnrichment(path);

    expect(enrichment?.inputTokens).toBe(18);
    expect(enrichment?.outputTokens).toBe(27);
    // The final assistant reply is the hook's own; only earlier ones are intermediate.
    expect(enrichment?.intermediateTexts).toEqual(["Let me look."]);
  });

  test("returns null for a transcript with no recoverable assistant turn", async () => {
    const path = await writeTranscript(["not json at all", "{ still not json"]);
    expect(await readTurnEnrichment(path)).toBeNull();
  });
});
