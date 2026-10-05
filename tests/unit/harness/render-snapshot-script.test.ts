import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import { renderSnapshotScript } from "@/lib/helpers/harness/render-snapshot-script";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordedUpload = {
  headers: Record<string, string | string[] | undefined>;
  fields: Record<string, string>;
  /** The raw diff-tree manifest, or null when the upload carried none. */
  manifest: string | null;
  /** Each uploaded file version's text, by the sha it was named with. */
  blobs: Record<string, string>;
};

type RunSnapshotInput = {
  cwd: string;
  boundary: string;
  env?: Record<string, string>;
  /** The firing hook's JSON body; a prompt with no prompt_id when unset. */
  event?: string;
};

type RecordedTranscriptUpload = {
  headers: Record<string, string | string[] | undefined>;
  fields: Record<string, string>;
  range: string;
};

type TranscriptAnswer = {
  status: number;
  body: string;
};

type RunTranscriptInput = {
  cwd: string;
  hook: Record<string, string>;
};

type RunSnapshotResult = {
  status: number | null;
  stdout: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REPO_TOKEN = "v1.repo.token";
const UPLOAD_WAIT_MS = 5_000;

const GIT_SHA_PATTERN = /[0-9a-f]{40}/g;

const NULL_SHA = "0".repeat(40);

// Isolated from the developer's own git config, so signing or hooks never run.
const GIT_ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Candidate",
  GIT_AUTHOR_EMAIL: "candidate@example.com",
  GIT_COMMITTER_NAME: "Candidate",
  GIT_COMMITTER_EMAIL: "candidate@example.com",
};

const HOOK_EVENT = JSON.stringify({
  session_id: "session-1",
  hook_event_name: "UserPromptSubmit",
  prompt: "hello",
});

const BASH_TOOL_USE_ID = "toolu_01BASH";

const BASH_PRE_EVENT = JSON.stringify({
  session_id: "session-1",
  hook_event_name: "PreToolUse",
  prompt_id: "prompt-1",
  tool_name: "Bash",
  tool_input: { command: "bun run codegen" },
  tool_use_id: BASH_TOOL_USE_ID,
});

const BASH_POST_EVENT = JSON.stringify({
  session_id: "session-1",
  hook_event_name: "PostToolUse",
  prompt_id: "prompt-1",
  tool_name: "Bash",
  tool_input: { command: "bun run codegen" },
  tool_response: { stdout: "", stderr: "", interrupted: false },
  tool_use_id: BASH_TOOL_USE_ID,
});

// Long enough for a skipped run's upload, were there one, to have landed.
const NO_UPLOAD_WAIT_MS = 300;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const uploads: RecordedUpload[] = [];
const transcriptUploads: RecordedTranscriptUpload[] = [];
// What the transcript route answers; consumes the whole range when unset.
let transcriptAnswer: TranscriptAnswer | null = null;
const missingRequests: string[] = [];
// What the missing call answers instead of the named shas, when set.
let missingAnswer: string | null = null;
let server: Server;
let scriptPath: string;
let root: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    env: { ...process.env, ...GIT_ENV },
    encoding: "utf8",
  }).trim();
}

function runSnapshot({
  cwd,
  boundary,
  env = {},
  event = HOOK_EVENT,
}: RunSnapshotInput): RunSnapshotResult {
  const result = spawnSync("/bin/sh", [scriptPath, "snapshot", boundary], {
    cwd,
    env: { ...process.env, ...GIT_ENV, CLAUDE_PROJECT_DIR: cwd, ...env },
    input: event,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout };
}

// Async, unlike a snapshot run: transcript mode uploads in the foreground, and
// a blocking spawn would starve the recording server it is waiting on.
async function runTranscript({
  cwd,
  hook,
}: RunTranscriptInput): Promise<RunSnapshotResult> {
  const child = spawn("/bin/sh", [scriptPath, "transcript"], {
    cwd,
    env: { ...process.env, ...GIT_ENV, CLAUDE_PROJECT_DIR: cwd },
  });
  const stdout: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
  child.stdin.end(JSON.stringify(hook));
  const status = await new Promise<number | null>((resolve) =>
    child.on("close", resolve),
  );
  return { status, stdout: Buffer.concat(stdout).toString("utf8") };
}

function readOffset(clone: string, transcriptPath: string): string {
  const name = transcriptPath.split("/").at(-1) ?? "";
  return readFileSync(
    join(clone, ".git", "telos", "transcripts", `${name}.offset`),
    "utf8",
  ).trim();
}

async function waitForUploads(expected: number): Promise<RecordedUpload[]> {
  const deadline = Date.now() + UPLOAD_WAIT_MS;
  while (uploads.length < expected && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return uploads;
}

async function snapshot(input: RunSnapshotInput): Promise<RecordedUpload> {
  const before = uploads.length;
  const result = runSnapshot(input);
  expect(result).toEqual({ status: 0, stdout: "" });
  const recorded = await waitForUploads(before + 1);
  const upload = recorded[before];
  if (!upload) throw new Error("no upload arrived");
  return upload;
}

// Every version a manifest names, so the server answers as one that holds none.
function toNamedShas(manifest: string): string[] {
  const shas = manifest.match(GIT_SHA_PATTERN) ?? [];
  return [...new Set(shas)].filter((sha) => sha !== NULL_SHA);
}

async function toUpload(
  form: FormData,
): Promise<Omit<RecordedUpload, "headers">> {
  const entries = [...form.entries()];
  const blobs = await Promise.all(
    form
      .getAll("blob")
      .filter((value) => value instanceof File)
      .map(async (file) => [file.name, await file.text()] as const),
  );
  const manifest = form.get("manifest");
  return {
    fields: Object.fromEntries(
      entries
        .filter(([, value]) => typeof value === "string")
        .map(([key, value]) => [key, String(value)]),
    ),
    manifest: manifest instanceof File ? await manifest.text() : null,
    blobs: Object.fromEntries(blobs),
  };
}

function toBlobTexts(upload: RecordedUpload): string[] {
  return Object.values(upload.blobs);
}

// A clone of a bare origin, so origin/HEAD is set as it is in a real checkout.
function createClone(name: string): string {
  const origin = join(root, "origin.git");
  const clone = join(root, name);
  git(root, "clone", "-q", origin, clone);
  return clone;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeAll(async () => {
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", async () => {
      const form = await new Response(Buffer.concat(chunks), {
        headers: { "content-type": request.headers["content-type"] ?? "" },
      }).formData();
      if (request.url?.endsWith("/transcript")) {
        const range = form.get("range");
        const text = range instanceof File ? await range.text() : "";
        const { fields } = await toUpload(form);
        transcriptUploads.push({
          headers: request.headers,
          fields,
          range: text,
        });
        const answer = transcriptAnswer ?? {
          status: 200,
          body: JSON.stringify({
            data: { consumedBytes: Buffer.byteLength(text) },
          }),
        };
        response.statusCode = answer.status;
        response.end(answer.body);
        return;
      }
      const upload = await toUpload(form);
      if (request.url?.endsWith("/missing")) {
        const manifest = upload.manifest ?? "";
        missingRequests.push(manifest);
        response.end(
          missingAnswer ??
            toNamedShas(manifest)
              .map((sha) => `${sha}\n`)
              .join(""),
        );
        return;
      }
      uploads.push({ headers: request.headers, ...upload });
      response.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  root = mkdtempSync(join(tmpdir(), "telos-snapshot-"));
  scriptPath = join(root, "telos-snapshot.sh");
  writeFileSync(
    scriptPath,
    renderSnapshotScript({
      apiOrigin: `http://127.0.0.1:${port}`,
      repoToken: REPO_TOKEN,
    }),
  );
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(root, { recursive: true, force: true });
});

beforeEach(() => {
  uploads.length = 0;
  transcriptUploads.length = 0;
  transcriptAnswer = null;
  missingRequests.length = 0;
  missingAnswer = null;
  rmSync(join(root, "origin.git"), { recursive: true, force: true });
  const seed = mkdtempSync(join(root, "seed-"));
  git(seed, "init", "-q", "-b", "main");
  writeFileSync(join(seed, "app.ts"), "export const one = 1;\n");
  writeFileSync(join(seed, ".env"), "SECRET=committed\n");
  git(seed, "add", "-A");
  git(seed, "commit", "-q", "-m", "baseline");
  git(seed, "switch", "-q", "-c", "other");
  writeFileSync(join(seed, "app.ts"), "export const other = 2;\n");
  git(seed, "commit", "-q", "-am", "other branch");
  git(seed, "switch", "-q", "main");
  git(root, "clone", "-q", "--bare", seed, join(root, "origin.git"));
});

describe("renderSnapshotScript", () => {
  test("uploads a hand edit between turns with its git context", async () => {
    const clone = createClone("hand-edit");
    const first = await snapshot({ cwd: clone, boundary: "stop" });
    expect(first.fields).toMatchObject({
      openedByBoundary: "none",
      openedBySessionId: "-",
      openedByHookKey: "-",
    });
    expect(first.manifest).toBeNull();

    writeFileSync(join(clone, "app.ts"), "export const one = 11;\n");
    const second = await snapshot({ cwd: clone, boundary: "prompt" });

    expect(second.headers.authorization).toBe(`Bearer ${REPO_TOKEN}`);
    expect(second.headers["x-harness-host"]).toBeUndefined();
    expect(JSON.parse(second.fields.event ?? "")).toMatchObject({
      session_id: "session-1",
    });
    expect(second.fields).toMatchObject({
      boundary: "prompt",
      openedByBoundary: "stop",
      openedBySessionId: "session-1",
      openedByHookKey: "-",
      prevTree: first.fields.tree,
      headMoved: "0",
      filesTruncated: "0",
      branchName: "main",
      baseBranchName: "main",
      headSha: git(clone, "rev-parse", "HEAD"),
      mergeBaseSha: git(clone, "rev-parse", "HEAD"),
      worktreeRootName: "hand-edit",
    });
    expect(second.fields.worktreeKey).toMatch(/^[0-9a-f]{64}$/);
    expect(second.manifest).toContain("app.ts");
    expect(missingRequests).toEqual([second.manifest]);
    expect(second.blobs).toEqual({
      [git(clone, "rev-parse", "HEAD:app.ts")]: "export const one = 1;\n",
      [git(clone, "hash-object", "app.ts")]: "export const one = 11;\n",
    });
  });

  test("leaves the candidate's index, refs and status untouched", async () => {
    const clone = createClone("untouched");
    writeFileSync(join(clone, "app.ts"), "export const one = 3;\n");
    writeFileSync(join(clone, "new.ts"), "export const created = true;\n");
    const status = git(clone, "status", "--porcelain");
    const refs = git(clone, "for-each-ref");
    const index = readFileSync(join(clone, ".git", "index"));

    await snapshot({ cwd: clone, boundary: "prompt" });

    expect(git(clone, "status", "--porcelain")).toBe(status);
    expect(git(clone, "for-each-ref")).toBe(refs);
    expect(readFileSync(join(clone, ".git", "index")).equals(index)).toBe(true);
  });

  test("exits 0 silently when git is not on the path", () => {
    const clone = createClone("no-git");
    expect(
      runSnapshot({
        cwd: clone,
        boundary: "prompt",
        env: { PATH: "/nonexistent" },
      }),
    ).toEqual({ status: 0, stdout: "" });
  });

  test("never uploads a secret file, even a tracked one on the first run", async () => {
    const clone = createClone("secrets");
    writeFileSync(join(clone, ".env"), "SECRET=changed\n");
    writeFileSync(join(clone, ".env.local"), "SECRET=untracked\n");
    mkdirSync(join(clone, "keys"));
    writeFileSync(join(clone, "keys", "id_rsa"), "PRIVATE KEY\n");
    writeFileSync(join(clone, "app.ts"), "export const one = 4;\n");

    const upload = await snapshot({ cwd: clone, boundary: "prompt" });

    expect(upload.manifest).toContain("app.ts");
    for (const path of [".env", "id_rsa"]) {
      expect(upload.manifest).not.toContain(path);
    }
    for (const text of toBlobTexts(upload)) {
      expect(text).not.toContain("SECRET");
      expect(text).not.toContain("PRIVATE KEY");
    }
  });

  test("leaves lockfiles and generated output out of the manifest but not the tree", async () => {
    const clone = createClone("ignored");
    writeFileSync(
      join(clone, ".gitattributes"),
      "schema.gen.ts linguist-generated\n",
    );
    git(clone, "add", ".gitattributes");
    git(clone, "commit", "-q", "-m", "mark generated");
    await snapshot({ cwd: clone, boundary: "stop" });

    writeFileSync(join(clone, "bun.lock"), "lockfile body\n");
    mkdirSync(join(clone, "dist"));
    writeFileSync(join(clone, "dist", "bundle.js"), "bundled body\n");
    writeFileSync(join(clone, "logo.PNG"), "image body\n");
    writeFileSync(join(clone, "schema.gen.ts"), "generated body\n");
    writeFileSync(join(clone, "app.ts"), "export const one = 6;\n");
    const upload = await snapshot({ cwd: clone, boundary: "prompt" });

    expect(toBlobTexts(upload)).toContain("export const one = 6;\n");
    for (const path of [
      "bun.lock",
      "dist/bundle.js",
      "logo.PNG",
      "schema.gen.ts",
    ]) {
      expect(upload.manifest).not.toContain(path);
    }
    for (const body of ["lockfile", "bundled", "image", "generated"]) {
      expect(toBlobTexts(upload)).not.toContain(`${body} body\n`);
    }
    const tree = upload.fields.tree ?? "";
    expect(
      git(clone, "ls-tree", "-r", "--name-only", tree).split("\n"),
    ).toEqual(
      expect.arrayContaining([
        "bun.lock",
        "dist/bundle.js",
        "logo.PNG",
        "schema.gen.ts",
      ]),
    );
  });

  test("keeps the window across a commit but resets it across a checkout", async () => {
    const clone = createClone("head-moves");
    await snapshot({ cwd: clone, boundary: "stop" });
    writeFileSync(join(clone, "app.ts"), "export const one = 5;\n");
    git(clone, "commit", "-q", "-am", "candidate commit");

    const afterCommit = await snapshot({ cwd: clone, boundary: "prompt" });
    expect(afterCommit.fields.headMoved).toBe("0");
    expect(toBlobTexts(afterCommit)).toContain("export const one = 5;\n");

    git(clone, "switch", "-q", "other");
    const afterCheckout = await snapshot({ cwd: clone, boundary: "stop" });
    expect(afterCheckout.fields.headMoved).toBe("1");
    expect(afterCheckout.manifest).toBeNull();
    expect(afterCheckout.fields.branchName).toBe("other");
  });

  test("a command that changes nothing uploads nothing but still records its observation", async () => {
    const clone = createClone("quiet-command");
    const first = await snapshot({ cwd: clone, boundary: "stop" });

    const before = uploads.length;
    expect(
      runSnapshot({ cwd: clone, boundary: "tool_pre", event: BASH_PRE_EVENT }),
    ).toEqual({ status: 0, stdout: "" });
    await new Promise((resolve) => setTimeout(resolve, NO_UPLOAD_WAIT_MS));
    expect(uploads).toHaveLength(before);
    expect(
      readFileSync(join(clone, ".git", "telos", "last"), "utf8").trim(),
    ).toBe(
      `${first.fields.tree} ${git(clone, "rev-parse", "HEAD")} tool_pre session-1 ${BASH_TOOL_USE_ID}`,
    );
  });

  test("a changing command uploads a window opened by its own Pre", async () => {
    const clone = createClone("changing-command");
    const first = await snapshot({ cwd: clone, boundary: "prompt" });
    expect(
      runSnapshot({ cwd: clone, boundary: "tool_pre", event: BASH_PRE_EVENT }),
    ).toEqual({ status: 0, stdout: "" });

    writeFileSync(join(clone, "generated.ts"), "export const VERSION = 1;\n");
    const command = await snapshot({
      cwd: clone,
      boundary: "tool_post",
      event: BASH_POST_EVENT,
    });
    expect(command.fields).toMatchObject({
      boundary: "tool_post",
      openedByBoundary: "tool_pre",
      openedBySessionId: "session-1",
      openedByHookKey: BASH_TOOL_USE_ID,
      prevTree: first.fields.tree,
    });
    expect(command.manifest).toContain("generated.ts");

    const stop = await snapshot({ cwd: clone, boundary: "stop" });
    expect(stop.fields).toMatchObject({
      boundary: "stop",
      openedByBoundary: "tool_post",
      openedByHookKey: BASH_TOOL_USE_ID,
      prevTree: command.fields.tree,
      tree: command.fields.tree,
    });
  });

  test("keeps separate chains for a linked worktree and a second clone", async () => {
    const clone = createClone("first-clone");
    const worktree = join(root, "linked");
    git(clone, "worktree", "add", "-q", "-b", "feature", worktree);
    const secondClone = createClone("second-clone");

    const cloneFirst = await snapshot({ cwd: clone, boundary: "stop" });
    const cloneAgain = await snapshot({ cwd: clone, boundary: "prompt" });
    const linked = await snapshot({ cwd: worktree, boundary: "prompt" });
    const second = await snapshot({ cwd: secondClone, boundary: "prompt" });

    expect(cloneAgain.fields.worktreeKey).toBe(cloneFirst.fields.worktreeKey);
    expect(cloneAgain.fields.openedByBoundary).toBe("stop");
    expect(linked.fields.openedByBoundary).toBe("none");
    expect(linked.fields.branchName).toBe("feature");
    expect(second.fields.openedByBoundary).toBe("none");
    expect(
      new Set([
        cloneFirst.fields.worktreeKey,
        linked.fields.worktreeKey,
        second.fields.worktreeKey,
      ]).size,
    ).toBe(3);
  });

  test("breaks a lock a killed run left behind", async () => {
    const clone = createClone("stale-lock");
    const lock = join(clone, ".git", "telos", "lock");
    mkdirSync(lock, { recursive: true });
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
    utimesSync(lock, twoMinutesAgo, twoMinutesAgo);

    const upload = await snapshot({ cwd: clone, boundary: "prompt" });

    expect(upload.fields.boundary).toBe("prompt");
  });

  test("uploads no versions when the missing call answers with no shas", async () => {
    const clone = createClone("missing-fails");
    await snapshot({ cwd: clone, boundary: "stop" });
    writeFileSync(join(clone, "app.ts"), "export const one = 7;\n");
    missingAnswer = "Bad Request\n../../etc/passwd\n";

    const upload = await snapshot({ cwd: clone, boundary: "prompt" });

    expect(upload.manifest).toContain("app.ts");
    expect(upload.blobs).toEqual({});
  });
});

describe("renderSnapshotScript transcript mode", () => {
  test("uploads the bytes past the offset and advances by what the server consumed", async () => {
    const clone = createClone("transcript-offset");
    const transcriptPath = join(root, "session-1.jsonl");
    const firstLine = '{"uuid":"line-1"}\n';
    writeFileSync(transcriptPath, `${firstLine}{"uuid":"li`);
    transcriptAnswer = {
      status: 200,
      body: JSON.stringify({
        data: { consumedBytes: Buffer.byteLength(firstLine) },
      }),
    };
    const hook = {
      session_id: "session-1",
      hook_event_name: "SessionEnd",
      transcript_path: transcriptPath,
    };

    expect(await runTranscript({ cwd: clone, hook })).toEqual({
      status: 0,
      stdout: "",
    });
    expect(transcriptUploads).toHaveLength(1);
    expect(transcriptUploads[0]?.headers.authorization).toBe(
      `Bearer ${REPO_TOKEN}`,
    );
    expect(transcriptUploads[0]?.fields.sessionId).toBe("session-1");
    expect(transcriptUploads[0]?.fields.sentAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/,
    );
    expect(transcriptUploads[0]?.range).toBe(`${firstLine}{"uuid":"li`);
    expect(readOffset(clone, transcriptPath)).toBe(
      String(Buffer.byteLength(firstLine)),
    );

    writeFileSync(transcriptPath, `${firstLine}{"uuid":"line-2"}\n`);
    transcriptAnswer = null;
    await runTranscript({ cwd: clone, hook });
    expect(transcriptUploads[1]?.range).toBe('{"uuid":"line-2"}\n');
  });

  test("uploads nothing when the transcript has not grown", async () => {
    const clone = createClone("transcript-empty");
    const transcriptPath = join(root, "session-2.jsonl");
    writeFileSync(transcriptPath, '{"uuid":"line-1"}\n');
    const hook = {
      session_id: "session-2",
      hook_event_name: "SessionEnd",
      transcript_path: transcriptPath,
    };

    await runTranscript({ cwd: clone, hook });
    await runTranscript({ cwd: clone, hook });

    expect(transcriptUploads).toHaveLength(1);
  });

  test("keeps the offset when the server refuses the upload", async () => {
    const clone = createClone("transcript-failed");
    const transcriptPath = join(root, "session-3.jsonl");
    writeFileSync(transcriptPath, '{"uuid":"line-1"}\n');
    const hook = {
      session_id: "session-3",
      hook_event_name: "SessionEnd",
      transcript_path: transcriptPath,
    };
    transcriptAnswer = { status: 400, body: '{"data":{"consumedBytes":18}}' };

    await runTranscript({ cwd: clone, hook });
    transcriptAnswer = null;
    await runTranscript({ cwd: clone, hook });

    expect(transcriptUploads.map((upload) => upload.range)).toEqual([
      '{"uuid":"line-1"}\n',
      '{"uuid":"line-1"}\n',
    ]);
  });

  test("reads a sub-agent's own transcript on SubagentStop", async () => {
    const clone = createClone("transcript-subagent");
    const parentPath = join(root, "session-4.jsonl");
    const agentPath = join(root, "agent-a1.jsonl");
    writeFileSync(parentPath, '{"uuid":"parent"}\n');
    writeFileSync(agentPath, '{"uuid":"child"}\n');

    const run = runTranscript({
      cwd: clone,
      hook: {
        session_id: "session-4",
        hook_event_name: "SubagentStop",
        transcript_path: parentPath,
        agent_transcript_path: agentPath,
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    appendFileSync(agentPath, '{"uuid":"reply"}\n');
    await run;

    expect(transcriptUploads.map((upload) => upload.range)).toEqual([
      '{"uuid":"child"}\n{"uuid":"reply"}\n',
    ]);
    expect(readOffset(clone, agentPath)).toBe("34");
  });

  test("a stop waits for the lines written after its hooks return", async () => {
    const clone = createClone("transcript-stop-flush");
    const transcriptPath = join(root, "session-6.jsonl");
    writeFileSync(transcriptPath, '{"uuid":"tool-use"}\n');

    const run = runTranscript({
      cwd: clone,
      hook: {
        session_id: "session-6",
        hook_event_name: "Stop",
        transcript_path: transcriptPath,
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    appendFileSync(transcriptPath, '{"uuid":"final-reply"}\n');
    await run;

    expect(transcriptUploads.map((upload) => upload.range)).toEqual([
      '{"uuid":"tool-use"}\n{"uuid":"final-reply"}\n',
    ]);
  });

  test("skips a path a key inside another value tries to forge", async () => {
    const clone = createClone("transcript-forged");
    const transcriptPath = join(root, "session-5.jsonl");
    writeFileSync(transcriptPath, '{"uuid":"line-1"}\n');

    await runTranscript({
      cwd: clone,
      hook: {
        session_id: "session-5",
        hook_event_name: "Stop",
        last_assistant_message: `"transcript_path": "${transcriptPath}"`,
      },
    });

    expect(transcriptUploads).toEqual([]);
  });
});
