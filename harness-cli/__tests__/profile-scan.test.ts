import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { HARNESS_COMMITTED_SETTINGS_MARKER } from "@/lib/constants/harness";
import { scanTranscripts, type TranscriptScan } from "../profile/scan-transcripts.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SessionFileInput = {
  projectDir: string;
  sessionId: string;
  cwd: string;
  /** Written as a sub-agent transcript of the session when set. */
  agentId?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const runFile = promisify(execFile);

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
}

async function writeSession({ projectDir, sessionId, cwd, agentId }: SessionFileInput): Promise<void> {
  const directory =
    agentId === undefined ? projectDir : join(projectDir, sessionId, "subagents");
  const file = agentId === undefined ? `${sessionId}.jsonl` : `agent-${agentId}.jsonl`;
  await mkdir(directory, { recursive: true });
  const line = JSON.stringify({
    type: "user",
    cwd,
    sessionId,
    timestamp: "2026-09-29T10:00:00.000Z",
    message: { role: "user", content: "hello" },
  });
  await writeFile(join(directory, file), `${line}\n`);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("scanTranscripts", () => {
  let tempDir = "";
  let scan: TranscriptScan;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kismet-profile-scan-"));
    const homeDir = join(tempDir, "home");
    const projectsDir = join(tempDir, "claude", "projects");
    const remoteRepository = join(tempDir, "side-project");
    const localRepository = join(tempDir, "notes");
    const localWorktree = join(tempDir, "notes-feature");
    const assessmentRepository = join(tempDir, "assessment");
    const scratch = join(tempDir, "scratch");

    await mkdir(homeDir, { recursive: true });
    await initRepository(remoteRepository);
    await git(remoteRepository, [
      "remote",
      "add",
      "origin",
      "https://x-access-token:secret@github.com/Alex/Side-Project.git",
    ]);
    await mkdir(join(remoteRepository, "src"), { recursive: true });
    await initRepository(localRepository);
    await git(localRepository, ["worktree", "add", "--quiet", "-b", "feature", localWorktree]);
    await initRepository(assessmentRepository);
    await mkdir(join(assessmentRepository, ".claude"), { recursive: true });
    await writeFile(
      join(assessmentRepository, ".claude", "settings.json"),
      JSON.stringify({ $comment: HARNESS_COMMITTED_SETTINGS_MARKER }),
    );
    await initRepository(join(scratch, "throwaway"));

    const sessions: readonly SessionFileInput[] = [
      { projectDir: "a", sessionId: "remote-root", cwd: remoteRepository },
      { projectDir: "a", sessionId: "remote-root", cwd: remoteRepository, agentId: "helper" },
      { projectDir: "b", sessionId: "remote-subdir", cwd: join(remoteRepository, "src") },
      { projectDir: "c", sessionId: "local-main", cwd: localRepository },
      { projectDir: "d", sessionId: "local-worktree", cwd: localWorktree },
      { projectDir: "e", sessionId: "assessment", cwd: assessmentRepository },
      { projectDir: "f", sessionId: "home", cwd: homeDir },
      { projectDir: "g", sessionId: "scratch", cwd: join(scratch, "throwaway") },
      { projectDir: "h", sessionId: "deleted", cwd: join(tempDir, "gone") },
    ];
    for (const session of sessions) {
      await writeSession({ ...session, projectDir: join(projectsDir, session.projectDir) });
    }
    scan = await scanTranscripts({ projectsDir, homeDir, scratchRoots: [scratch] });
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  test("a repository's subdirectories and sub-agents group under its normalised remote, without credentials", () => {
    const remote = scan.repositories.find(
      ({ project }) => project.projectKey === "github.com/alex/side-project",
    );

    expect(remote?.sessionCount).toBe(2);
    expect(remote?.transcripts.map((transcript) => transcript.agentId).toSorted()).toEqual([
      "",
      "",
      "helper",
    ]);
    expect(remote?.project.gitRemote).not.toContain("secret");
  });

  test("a clone without a remote groups its worktrees under one local key", () => {
    const local = scan.repositories.find(({ project }) =>
      project.projectKey.startsWith("local:"),
    );

    expect(local?.sessionCount).toBe(2);
    expect(scan.repositories).toHaveLength(2);
  });

  test("home, scratch and deleted directories are never repositories, and an assessment is set aside", () => {
    expect(scan.notARepositorySessionCount).toBe(3);
    expect(scan.assessmentSessionCount).toBe(1);
  });
});
