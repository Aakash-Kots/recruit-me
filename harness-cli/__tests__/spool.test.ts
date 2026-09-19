import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import type { ClaudeHookEvent, HarnessTelemetryBatch } from "@/lib/schemas";
import { buildHookSpool } from "../commands/hook.ts";
import type { HarnessConnectionRecord } from "../runtime/connection.ts";
import { flushSpool } from "../spool/flush-spool.ts";
import { appendSpoolLines, readSpoolLines } from "../spool/spool-file.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT = "assessment-1";

const PROMPT_EVENT: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  session_id: "session-1",
  cwd: "/home/candidate/repo",
  prompt_id: "prompt-1",
  prompt: "Fix the failing test",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const originalFetch = globalThis.fetch;

function connection(overrides: Partial<HarnessConnectionRecord> = {}): HarnessConnectionRecord {
  return {
    assessmentId: ASSESSMENT,
    pushToken: "v1.payload.signature",
    apiOrigin: "https://ingest.test",
    pushExpiresAt: Date.now() + 3_600_000,
    ...overrides,
  };
}

// Records every posted batch and answers each with the given status, so a test
// can assert both what left the spool and what the classifier did with the reply.
function mockFetch(statuses: readonly number[]): HarnessTelemetryBatch[] {
  const batches: HarnessTelemetryBatch[] = [];
  let call = 0;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    batches.push(JSON.parse(init.body as string) as HarnessTelemetryBatch);
    const status = statuses[Math.min(call, statuses.length - 1)] ?? 200;
    call += 1;
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return batches;
}

async function seedSpool(): Promise<void> {
  const { spoolLines } = await buildHookSpool({
    event: PROMPT_EVENT,
    receivedAt: new Date(),
    sessions: {},
    enrichment: null,
  });
  await appendSpoolLines(ASSESSMENT, spoolLines);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("flushSpool", () => {
  beforeEach(async () => {
    const dir = await mkdtemp(join(tmpdir(), "harness-spool-"));
    process.env.XDG_CONFIG_HOME = join(dir, "config");
    process.env.XDG_STATE_HOME = join(dir, "state");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test("truncates the spool once a batch is accepted", async () => {
    await seedSpool();
    mockFetch([200]);

    const result = await flushSpool(connection());

    expect(result.lastStatus).toBe(200);
    expect(result.lastFlushedCount).toBeGreaterThan(0);
    expect(await readSpoolLines(ASSESSMENT)).toHaveLength(0);
  });

  test("keeps the spool intact when the endpoint is unavailable", async () => {
    await seedSpool();
    const before = (await readSpoolLines(ASSESSMENT)).length;
    mockFetch([503]);

    const result = await flushSpool(connection());

    expect(result.lastStatus).toBe(503);
    expect(await readSpoolLines(ASSESSMENT)).toHaveLength(before);
  });

  test("keeps the spool intact when nothing answers", async () => {
    await seedSpool();
    const before = (await readSpoolLines(ASSESSMENT)).length;
    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    const result = await flushSpool(connection());

    expect(result.lastStatus).toBeNull();
    expect(await readSpoolLines(ASSESSMENT)).toHaveLength(before);
  });

  test("drops the spool and records a reason on 401", async () => {
    await seedSpool();
    mockFetch([401]);

    const result = await flushSpool(connection());

    expect(result.lastStatus).toBe(401);
    expect(result.lastDropReason).not.toBeNull();
    expect(await readSpoolLines(ASSESSMENT)).toHaveLength(0);
  });

  test("clears the spool without posting when the token has expired", async () => {
    await seedSpool();
    const batches = mockFetch([200]);

    const result = await flushSpool(connection({ pushExpiresAt: Date.now() - 1 }));

    expect(batches).toHaveLength(0);
    expect(result.lastDropReason).not.toBeNull();
    expect(await readSpoolLines(ASSESSMENT)).toHaveLength(0);
  });

  test("keeps client event ids stable across a retry then a success", async () => {
    await seedSpool();
    const batches = mockFetch([503, 200]);

    await flushSpool(connection());
    await flushSpool(connection());

    expect(batches).toHaveLength(2);
    const [first, second] = batches;
    const firstId = (first?.events[0] as { clientEventId?: string })?.clientEventId;
    const secondId = (second?.events[0] as { clientEventId?: string })?.clientEventId;
    expect(firstId).toBeDefined();
    expect(firstId).toBe(secondId);
    expect(await readSpoolLines(ASSESSMENT)).toHaveLength(0);
  });
});
