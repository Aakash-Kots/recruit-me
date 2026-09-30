import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { AGENTIC_RANGE_READ_CAP_BYTES } from "@/lib/constants/agentic-profile";
import { AgenticCaptureSessionSource } from "@/lib/enums/agentic-profile";
import type { AgenticRangeUpload } from "@/lib/schemas";
import {
  LocalProjectStatus,
  readLocalProjects,
  readProfileStatus,
  readTranscriptOffsets,
  writeTranscriptOffsets,
  type ProfileConnection,
} from "../profile/profile-state.ts";
import { ProjectKind, type RepositoryProject } from "../profile/resolve-project.ts";
import type { ScannedTranscript } from "../profile/scan-transcripts.ts";
import { TranscriptUploadOutcome, uploadTranscript } from "../profile/upload-ranges.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeResponse = {
  status: number;
  body: unknown;
};

/** Overrides the fake server's offset bookkeeping for one request; null falls through to it. */
type RespondOverride = (upload: AgenticRangeUpload) => FakeResponse | null;

type FakeServer = {
  uploads: AgenticRangeUpload[];
  storedOffset: () => number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIXTURE = join(
  import.meta.dir,
  "../../tests/unit/agentic-profile/fixtures/plain-multi-turn.jsonl",
);

const PROJECT_ROOT = "/home/dev/acme-app";

const CONNECTION: ProfileConnection = {
  deviceToken: "rmp_test",
  deviceId: "device-1",
  apiOrigin: "http://kismet.test",
  candidateEmail: "dev@example.com",
  connectedAt: "2026-09-29T00:00:00.000Z",
};

const PROJECT: RepositoryProject = {
  kind: ProjectKind.Repository,
  projectKey: "github.com/acme/acme-app",
  displayName: "acme/acme-app",
  gitRemote: "git@github.com:acme/acme-app.git",
  root: PROJECT_ROOT,
};

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors the range route's offset rules: behind answers the stored offset,
// ahead is a gap, equal advances.
function installFakeServer(override: RespondOverride = () => null): FakeServer {
  const uploads: AgenticRangeUpload[] = [];
  let stored = 0;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const upload = JSON.parse(
      gunzipSync(init?.body as Uint8Array).toString("utf8"),
    ) as AgenticRangeUpload;
    uploads.push(upload);
    const overridden = override(upload);
    const { status, body } =
      overridden ??
      (upload.fromOffset > stored
        ? {
            status: 409,
            body: { error: { code: "OFFSET_GAP", message: "gap", acknowledgedOffset: stored } },
          }
        : (() => {
            if (upload.fromOffset === stored) stored += upload.consumedBytes;
            return { status: 200, body: { data: { acknowledgedOffset: stored } } };
          })());
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { uploads, storedOffset: () => stored };
}

function toTranscript(file: string): ScannedTranscript {
  return {
    file,
    claudeSessionId: "sess-1",
    agentId: "",
    projectRoot: PROJECT_ROOT,
    sizeBytes: 0,
    startedAt: new Date("2026-09-29T10:00:00.000Z"),
    modifiedAt: new Date("2026-09-29T10:00:00.000Z"),
  };
}

async function upload(file: string, deadlineMs?: number): Promise<TranscriptUploadOutcome> {
  return uploadTranscript({
    connection: CONNECTION,
    project: PROJECT,
    transcript: toTranscript(file),
    source: AgenticCaptureSessionSource.Backfill,
    homeDir: "/home/dev",
    deadlineMs,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("uploadTranscript", () => {
  let tempDir = "";
  let transcriptFile = "";
  let fixture = "";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kismet-profile-upload-"));
    process.env.XDG_CONFIG_HOME = join(tempDir, "config");
    process.env.XDG_STATE_HOME = join(tempDir, "state");
    transcriptFile = join(tempDir, "sess-1.jsonl");
    fixture = await readFile(FIXTURE, "utf8");
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    await rm(tempDir, { recursive: true, force: true });
  });

  test("uploads a transcript from zero, storing the acknowledged offset and no raw content", async () => {
    await writeFile(transcriptFile, fixture);
    const server = installFakeServer();

    expect(await upload(transcriptFile)).toBe(TranscriptUploadOutcome.CaughtUp);

    const size = Buffer.byteLength(fixture);
    expect(server.uploads).toHaveLength(1);
    expect(server.uploads[0]).toMatchObject({
      projectKey: PROJECT.projectKey,
      claudeSessionId: "sess-1",
      fromOffset: 0,
      consumedBytes: size,
    });
    expect(server.uploads[0]?.records.length).toBeGreaterThan(0);
    expect(JSON.stringify(server.uploads)).not.toContain("CANARY_TOOL_OUTPUT");
    expect((await readTranscriptOffsets())[transcriptFile]).toBe(size);
  });

  test("a range ending mid-line advances to the last newline, and the rest follows once written", async () => {
    const [firstLine = "", secondLine = ""] = fixture.split("\n");
    await writeFile(transcriptFile, `${firstLine}\n${secondLine.slice(0, 40)}`);
    const server = installFakeServer();

    await upload(transcriptFile);
    expect(server.uploads[0]?.consumedBytes).toBe(Buffer.byteLength(firstLine) + 1);

    await appendFile(transcriptFile, `${secondLine.slice(40)}\n`);
    await upload(transcriptFile);

    expect(server.uploads[1]?.fromOffset).toBe(Buffer.byteLength(firstLine) + 1);
    expect(server.storedOffset()).toBe(Buffer.byteLength(`${firstLine}\n${secondLine}\n`));
  });

  test("offsets persist, so a second run sends nothing", async () => {
    await writeFile(transcriptFile, fixture);
    const server = installFakeServer();

    await upload(transcriptFile);
    await upload(transcriptFile);

    expect(server.uploads).toHaveLength(1);
  });

  test("a 409 rewinds to the server's offset and uploads from there", async () => {
    await writeFile(transcriptFile, fixture);
    await writeTranscriptOffsets({ [transcriptFile]: 10 });
    const server = installFakeServer();

    expect(await upload(transcriptFile)).toBe(TranscriptUploadOutcome.CaughtUp);

    expect(server.uploads.map((sent) => sent.fromOffset)).toEqual([10, 0]);
    expect((await readTranscriptOffsets())[transcriptFile]).toBe(Buffer.byteLength(fixture));
  });

  test.each([
    [403, TranscriptUploadOutcome.ProjectNotIncluded, LocalProjectStatus.Pending],
    [410, TranscriptUploadOutcome.ProjectExcluded, LocalProjectStatus.Excluded],
  ])("a %i stops the upload and records the project locally", async (status, outcome, localStatus) => {
    await writeFile(transcriptFile, fixture);
    installFakeServer(() => ({ status, body: { error: { code: "X", message: "x" } } }));

    expect(await upload(transcriptFile)).toBe(outcome);

    expect((await readLocalProjects())[PROJECT.projectKey]?.status).toBe(localStatus);
    expect((await readTranscriptOffsets())[transcriptFile]).toBeUndefined();
  });

  test("a 401 marks the device revoked", async () => {
    await writeFile(transcriptFile, fixture);
    installFakeServer(() => ({ status: 401, body: null }));

    expect(await upload(transcriptFile)).toBe(TranscriptUploadOutcome.Revoked);

    expect((await readProfileStatus()).revoked).toBe(true);
  });

  test("a range the server refuses is sent again without records, so the session never sticks", async () => {
    await writeFile(transcriptFile, fixture);
    const server = installFakeServer((sent) =>
      sent.records.length > 0
        ? { status: 400, body: { error: { code: "INVALID_RANGE", message: "bad" } } }
        : null,
    );

    expect(await upload(transcriptFile)).toBe(TranscriptUploadOutcome.CaughtUp);

    expect(server.uploads.map((sent) => sent.records.length === 0)).toEqual([false, true]);
    expect(server.storedOffset()).toBe(Buffer.byteLength(fixture));
    expect((await readProfileStatus()).lastError).toContain("refused (400)");
  });

  test("a line longer than the read cap is read whole and still advances the offset", async () => {
    const pasted = JSON.stringify({
      parentUuid: null,
      cwd: PROJECT_ROOT,
      sessionId: "sess-1",
      uuid: "u-big",
      timestamp: "2026-09-29T10:00:00.000Z",
      type: "user",
      message: { role: "user", content: "x".repeat(AGENTIC_RANGE_READ_CAP_BYTES + 1024) },
    });
    await writeFile(transcriptFile, `${pasted}\n${fixture}`);
    const server = installFakeServer();

    expect(await upload(transcriptFile)).toBe(TranscriptUploadOutcome.CaughtUp);

    expect(server.uploads[0]?.consumedBytes).toBeGreaterThan(AGENTIC_RANGE_READ_CAP_BYTES);
    expect(server.storedOffset()).toBe(Buffer.byteLength(`${pasted}\n${fixture}`));
  });

  test("a deadline already passed defers without a request", async () => {
    await writeFile(transcriptFile, fixture);
    const server = installFakeServer();

    expect(await upload(transcriptFile, Date.now() - 1)).toBe(TranscriptUploadOutcome.Deferred);

    expect(server.uploads).toHaveLength(0);
  });

  test("a 5xx is not retried when the backoff would outlive the deadline", async () => {
    await writeFile(transcriptFile, fixture);
    const server = installFakeServer(() => ({ status: 503, body: null }));

    expect(await upload(transcriptFile, Date.now() + 500)).toBe(TranscriptUploadOutcome.Failed);

    expect(server.uploads).toHaveLength(1);
  });

  test("a request that hangs is aborted at the deadline and deferred", async () => {
    await writeFile(transcriptFile, fixture);
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    const startedAt = Date.now();

    expect(await upload(transcriptFile, startedAt + 200)).toBe(TranscriptUploadOutcome.Deferred);

    expect(Date.now() - startedAt).toBeLessThan(2_000);
    expect((await readTranscriptOffsets())[transcriptFile]).toBeUndefined();
  });
});
