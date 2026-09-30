import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";
import { HARNESS_COMMITTED_SETTINGS_MARKER } from "@/lib/constants/harness";
import {
  AgenticCaptureProjectStatus,
  AgenticCaptureSessionSource,
} from "@/lib/enums/agentic-profile";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import type { AgenticProjectAnnouncement, AgenticRangeUpload } from "@/lib/schemas";
import { handleProfileHook } from "../commands/profile/hook.ts";
import {
  LocalProjectStatus,
  readLocalProjects,
  readProfileStatus,
  writeLocalProjects,
  writeProfileConnection,
  type ProfileConnection,
} from "../profile/profile-state.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeResponse = {
  status: number;
  body: unknown;
};

type FakeServerInput = {
  /** The status `POST /projects` answers with. */
  announcedStatus?: AgenticCaptureProjectStatus;
  /** Overrides every range's answer; null falls through to acknowledging it. */
  respondToRange?: (upload: AgenticRangeUpload) => FakeResponse | null;
};

type FakeServer = {
  announcements: AgenticProjectAnnouncement[];
  ranges: AgenticRangeUpload[];
};

type SessionFileInput = {
  sessionId: string;
  cwd: string;
  /** Written as a sub-agent transcript of the session when set. */
  agentId?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIXTURE = join(
  import.meta.dir,
  "../../tests/unit/agentic-profile/fixtures/plain-multi-turn.jsonl",
);

const FIXTURE_CWD = "/home/dev/acme-app";

const PROJECT_KEY = "github.com/acme/acme-app";

const CONNECTION: ProfileConnection = {
  deviceToken: "rmp_test",
  deviceId: "device-1",
  apiOrigin: "http://kismet.test",
  candidateEmail: "dev@example.com",
  connectedAt: "2026-09-29T00:00:00.000Z",
};

const runFile = promisify(execFile);
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function git(cwd: string, args: readonly string[]): Promise<void> {
  await runFile("git", [
    "-C",
    cwd,
    "-c",
    "user.email=dev@example.com",
    "-c",
    "user.name=Dev",
    ...args,
  ]);
}

async function initRepository(root: string): Promise<void> {
  await mkdir(root, { recursive: true });
  await git(root, ["init", "--quiet"]);
  await git(root, ["commit", "--quiet", "--allow-empty", "-m", "init"]);
  await git(root, ["remote", "add", "origin", "https://github.com/acme/acme-app.git"]);
}

function installFakeServer({
  announcedStatus = AgenticCaptureProjectStatus.Pending,
  respondToRange = () => null,
}: FakeServerInput = {}): FakeServer {
  const announcements: AgenticProjectAnnouncement[] = [];
  const ranges: AgenticRangeUpload[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const respond = ({ status, body }: FakeResponse) =>
      new Response(JSON.stringify(body), { status });
    if (String(input).endsWith("/projects")) {
      announcements.push(JSON.parse(String(init?.body)) as AgenticProjectAnnouncement);
      return respond({ status: 200, body: { data: { status: announcedStatus } } });
    }
    const upload = JSON.parse(
      gunzipSync(init?.body as Uint8Array).toString("utf8"),
    ) as AgenticRangeUpload;
    ranges.push(upload);
    return respond(
      respondToRange(upload) ?? {
        status: 200,
        body: { data: { acknowledgedOffset: upload.fromOffset + upload.consumedBytes } },
      },
    );
  }) as typeof fetch;
  return { announcements, ranges };
}

function toPayload(transcriptPath: string): string {
  return JSON.stringify({
    hook_event_name: ClaudeHookEventName.Stop,
    session_id: "sess-1",
    transcript_path: transcriptPath,
    cwd: "/ignored",
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("handleProfileHook", () => {
  let tempDir = "";
  let homeDir = "";
  let projectsDir = "";
  let repository = "";
  let transcriptPath = "";
  let fixture = "";

  async function writeSession({ sessionId, cwd, agentId }: SessionFileInput): Promise<string> {
    const projectDir = join(projectsDir, "-acme-app");
    const file =
      agentId === undefined
        ? join(projectDir, `${sessionId}.jsonl`)
        : join(projectDir, sessionId, "subagents", `agent-${agentId}.jsonl`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(
      file,
      fixture.replaceAll(FIXTURE_CWD, cwd).replaceAll('"sess-1"', `"${sessionId}"`),
    );
    return file;
  }

  async function runHook(startedAtMs = Date.now()): Promise<void> {
    await handleProfileHook({ payload: toPayload(transcriptPath), startedAtMs, homeDir });
  }

  async function setProject(status: LocalProjectStatus, backlogComplete = false): Promise<void> {
    await writeLocalProjects({ [PROJECT_KEY]: { status, backlogComplete } });
  }

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kismet-profile-hook-"));
    homeDir = join(tempDir, "home");
    projectsDir = join(tempDir, "claude", "projects");
    repository = join(homeDir, "acme-app");
    process.env.XDG_CONFIG_HOME = join(tempDir, "config");
    process.env.XDG_STATE_HOME = join(tempDir, "state");
    process.env.CLAUDE_CONFIG_DIR = join(tempDir, "claude");
    fixture = await readFile(FIXTURE, "utf8");
    await initRepository(repository);
    await writeProfileConnection(CONNECTION);
    transcriptPath = await writeSession({ sessionId: "sess-1", cwd: repository });
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    await rm(tempDir, { recursive: true, force: true });
  });

  test("a declined project makes no request at all", async () => {
    await setProject(LocalProjectStatus.Declined);
    const server = installFakeServer();

    await runHook();

    expect(server.announcements).toHaveLength(0);
    expect(server.ranges).toHaveLength(0);
  });

  test("a new repository is announced live, by name, and uploads nothing while pending", async () => {
    const server = installFakeServer();

    await runHook();

    expect(server.announcements).toEqual([
      {
        projectKey: PROJECT_KEY,
        displayName: "acme/acme-app",
        gitRemote: "https://github.com/acme/acme-app.git",
        source: AgenticCaptureSessionSource.Live,
      },
    ]);
    expect(server.ranges).toHaveLength(0);
    expect((await readLocalProjects())[PROJECT_KEY]?.status).toBe(LocalProjectStatus.Pending);
  });

  test("once kept, the session and its sub-agents upload live, then the backlog drains as history", async () => {
    await writeSession({ sessionId: "sess-1", cwd: repository, agentId: "helper" });
    await writeSession({ sessionId: "sess-0", cwd: repository });
    await setProject(LocalProjectStatus.Pending, true);
    const server = installFakeServer({ announcedStatus: AgenticCaptureProjectStatus.Included });

    await runHook();

    expect(server.announcements[0]?.source).toBe(AgenticCaptureSessionSource.Live);
    expect(
      server.ranges.map(({ claudeSessionId, agentId, source, fromOffset }) => ({
        claudeSessionId,
        agentId,
        source,
        fromOffset,
      })),
    ).toEqual([
      { claudeSessionId: "sess-1", agentId: "", source: AgenticCaptureSessionSource.Live, fromOffset: 0 },
      { claudeSessionId: "sess-1", agentId: "helper", source: AgenticCaptureSessionSource.Live, fromOffset: 0 },
      { claudeSessionId: "sess-0", agentId: "", source: AgenticCaptureSessionSource.Backfill, fromOffset: 0 },
    ]);
    expect((await readLocalProjects())[PROJECT_KEY]).toEqual({
      status: LocalProjectStatus.Included,
      backlogComplete: true,
    });

    await runHook();
    expect(server.ranges).toHaveLength(3);
  });

  test("an included project with its backlog done only uploads its own session", async () => {
    await writeSession({ sessionId: "sess-0", cwd: repository });
    await setProject(LocalProjectStatus.Included, true);
    const server = installFakeServer();

    await runHook();

    expect(server.announcements).toHaveLength(0);
    expect(server.ranges.map(({ claudeSessionId }) => claudeSessionId)).toEqual(["sess-1"]);
  });

  test.each([
    [403, LocalProjectStatus.Pending],
    [410, LocalProjectStatus.Excluded],
  ])("a %i stops the hook and records the project locally", async (status, localStatus) => {
    await writeSession({ sessionId: "sess-0", cwd: repository });
    await setProject(LocalProjectStatus.Included);
    const server = installFakeServer({ respondToRange: () => ({ status, body: null }) });

    await runHook();

    expect(server.ranges).toHaveLength(1);
    expect((await readLocalProjects())[PROJECT_KEY]?.status).toBe(localStatus);
  });

  test("a 401 marks the device revoked, and the next hook makes no request", async () => {
    await setProject(LocalProjectStatus.Included);
    const server = installFakeServer({ respondToRange: () => ({ status: 401, body: null }) });

    await runHook();
    await runHook();

    expect(server.ranges).toHaveLength(1);
    expect((await readProfileStatus()).revoked).toBe(true);
  });

  test("a hook out of time defers and leaves the backlog for the next one", async () => {
    await setProject(LocalProjectStatus.Included, true);
    const server = installFakeServer();

    await runHook(Date.now() - 60_000);

    expect(server.ranges).toHaveLength(0);
    expect((await readLocalProjects())[PROJECT_KEY]?.backlogComplete).toBe(false);
  });

  test("an assessment repository, a transcript outside Claude's projects and a garbage payload make no request", async () => {
    const server = installFakeServer();
    const assessment = join(homeDir, "assessment");
    await initRepository(assessment);
    await mkdir(join(assessment, ".claude"), { recursive: true });
    await writeFile(
      join(assessment, ".claude", "settings.json"),
      JSON.stringify({ $comment: HARNESS_COMMITTED_SETTINGS_MARKER }),
    );
    transcriptPath = await writeSession({ sessionId: "sess-2", cwd: assessment });
    await runHook();

    transcriptPath = join(tempDir, "elsewhere.jsonl");
    await writeFile(transcriptPath, fixture.replaceAll(FIXTURE_CWD, repository));
    await runHook();

    await handleProfileHook({ payload: "not json", startedAtMs: Date.now(), homeDir });

    expect(server.announcements).toHaveLength(0);
    expect(server.ranges).toHaveLength(0);
  });

  test("the CLI exits 0 silently on garbage stdin and an unreachable server", async () => {
    await writeProfileConnection({ ...CONNECTION, apiOrigin: "http://127.0.0.1:9" });
    await setProject(LocalProjectStatus.Included);
    const env = { ...process.env, HOME: homeDir };
    const run = (stdin: string) => {
      const child = Bun.spawnSync(
        [process.execPath, join(import.meta.dir, "../main.ts"), "profile", "hook"],
        { stdin: new TextEncoder().encode(stdin), env },
      );
      return { exitCode: child.exitCode, output: `${child.stdout}${child.stderr}` };
    };

    expect(run("garbage")).toEqual({ exitCode: 0, output: "" });
    expect(run(toPayload(transcriptPath))).toEqual({ exitCode: 0, output: "" });
  });
});
