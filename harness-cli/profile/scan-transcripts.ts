import { open, readdir, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import { runWithParallelism } from "@/lib/helpers/common/run-with-parallelism";
import {
  ProjectKind,
  resolveProject,
  type RepositoryProject,
  type ResolvedProject,
} from "./resolve-project.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One transcript file on disk: a main session or one of its sub-agents. */
export type ScannedTranscript = {
  file: string;
  claudeSessionId: string;
  /** `''` for the main transcript, the sub-agent id otherwise. */
  agentId: string;
  /** The checkout the session ran in, which condensed paths are made relative to. */
  projectRoot: string;
  sizeBytes: number;
  /** The first event's time, or the file's modification time without one. */
  startedAt: Date;
  modifiedAt: Date;
};

/** One repository's transcripts, oldest first, with the counts the checklist shows. */
export type ScannedRepository = {
  project: RepositoryProject;
  transcripts: readonly ScannedTranscript[];
  sessionCount: number;
  firstActivityAt: Date;
  lastActivityAt: Date;
};

/** Every transcript on this machine, grouped by repository, plus what is never uploaded. */
export type TranscriptScan = {
  repositories: readonly ScannedRepository[];
  notARepositorySessionCount: number;
  assessmentSessionCount: number;
  firstActivityAt: Date | null;
};

/** Where to look for transcripts and how to classify their working directories. */
export type ScanTranscriptsInput = {
  projectsDir: string;
  homeDir: string;
  /** Directories whose sessions are throwaway work; defaults to `/tmp`. */
  scratchRoots?: readonly string[];
};

/** A transcript's session, working directory and size, read from its first lines. */
export type TranscriptHead = {
  file: string;
  claudeSessionId: string;
  agentId: string;
  cwd: string;
  sizeBytes: number;
  startedAt: Date;
  modifiedAt: Date;
};

type SessionFields = {
  cwd: string;
  sessionId: string;
  timestamp: string | null;
};

type ClassifiedHead = {
  head: TranscriptHead;
  project: ResolvedProject;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HEAD_CHUNK_BYTES = 64 * 1024;

// The line carrying `cwd` is almost always the first or second; a head this
// long without one is not a session transcript.
const HEAD_LIMIT_BYTES = 4 * 1024 * 1024;

// Well under the default open-file limit, and enough to overlap git's latency.
const SCAN_PARALLELISM = 16;

const SUBAGENT_FILE = /^agent-(.+)\.jsonl$/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `<project-dir>/<session>.jsonl` and `<project-dir>/<session>/subagents/agent-<id>.jsonl`.
// A sub-agent's id comes from its file name, so it can never collide with its
// parent's `''` even when its lines omit `agentId`.
/** A transcript's agent id from its path below the projects directory, or null when it is not a transcript. */
export function toTranscriptAgentId(relativePath: string): string | null {
  const parts = relativePath.split(sep);
  if (parts.length === 2 && parts[1]?.endsWith(".jsonl")) return "";
  if (parts.length === 4 && parts[2] === "subagents") {
    return SUBAGENT_FILE.exec(parts[3] ?? "")?.[1] ?? null;
  }
  return null;
}

function readSessionFields(line: string): SessionFields | null {
  try {
    const entry: unknown = JSON.parse(line);
    if (typeof entry !== "object" || entry === null) return null;
    const { cwd, sessionId, timestamp } = entry as Record<string, unknown>;
    if (typeof cwd !== "string" || typeof sessionId !== "string" || sessionId === "") {
      return null;
    }
    return { cwd, sessionId, timestamp: typeof timestamp === "string" ? timestamp : null };
  } catch {
    return null;
  }
}

// Directory names are a lossy encoding of the launch path, so the working
// directory is read from the first line that carries one.
/** Read a transcript's session id and working directory, or null when no line carries them yet. */
export async function readTranscriptHead(
  file: string,
  agentId: string,
): Promise<TranscriptHead | null> {
  const info = await stat(file);
  const handle = await open(file, "r");
  try {
    const decoder = new TextDecoder();
    let pending = "";
    for (let position = 0; position < Math.min(info.size, HEAD_LIMIT_BYTES); ) {
      const buffer = new Uint8Array(HEAD_CHUNK_BYTES);
      const { bytesRead } = await handle.read(buffer, 0, HEAD_CHUNK_BYTES, position);
      if (bytesRead === 0) break;
      position += bytesRead;
      const lines = (pending + decoder.decode(buffer.subarray(0, bytesRead), { stream: true })).split("\n");
      pending = lines.pop() ?? "";
      const fields = lines.map(readSessionFields).find((found) => found !== null);
      if (fields) {
        const startedAt = fields.timestamp ? new Date(fields.timestamp) : info.mtime;
        return {
          file,
          claudeSessionId: fields.sessionId,
          agentId,
          cwd: fields.cwd,
          sizeBytes: info.size,
          startedAt: Number.isNaN(startedAt.getTime()) ? info.mtime : startedAt,
          modifiedAt: info.mtime,
        };
      }
    }
    return null;
  } finally {
    await handle.close();
  }
}

function toRepositoryGroups(classified: readonly ClassifiedHead[]): ScannedRepository[] {
  const repositoryHeads = classified.flatMap(({ head, project }) =>
    project.kind === ProjectKind.Repository ? [{ head, project }] : [],
  );
  const projectKeys = [...new Set(repositoryHeads.map(({ project }) => project.projectKey))];
  return projectKeys
    .flatMap((projectKey) => {
      const entries = repositoryHeads.filter(({ project }) => project.projectKey === projectKey);
      const transcripts = entries
        .map(({ head, project }) => ({
          file: head.file,
          claudeSessionId: head.claudeSessionId,
          agentId: head.agentId,
          projectRoot: project.root,
          sizeBytes: head.sizeBytes,
          startedAt: head.startedAt,
          modifiedAt: head.modifiedAt,
        }))
        .toSorted((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
      const [first] = entries;
      const [oldest] = transcripts;
      if (!first || !oldest) return [];
      return [
        {
          project: first.project,
          transcripts,
          sessionCount: new Set(transcripts.map((transcript) => transcript.claudeSessionId)).size,
          firstActivityAt: oldest.startedAt,
          lastActivityAt: new Date(
            transcripts.reduce(
              (latest, transcript) => Math.max(latest, transcript.modifiedAt.getTime()),
              0,
            ),
          ),
        },
      ];
    })
    .toSorted((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
}

function countSessions(classified: readonly ClassifiedHead[], kind: ProjectKind): number {
  return new Set(
    classified
      .filter((entry) => entry.project.kind === kind)
      .map((entry) => entry.head.claudeSessionId),
  ).size;
}

// /////////////////////////////////////////////
/* Scan */
// /////////////////////////////////////////////

/** Find every Claude Code transcript on this machine and group it by the repository it ran in. */
export async function scanTranscripts({
  projectsDir,
  homeDir,
  scratchRoots,
}: ScanTranscriptsInput): Promise<TranscriptScan> {
  const relativePaths = await readdir(projectsDir, { recursive: true }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  const candidates = relativePaths.flatMap((relativePath) => {
    const agentId = toTranscriptAgentId(relativePath);
    return agentId === null ? [] : [{ file: join(projectsDir, relativePath), agentId }];
  });

  const heads: TranscriptHead[] = [];
  await runWithParallelism({
    items: candidates,
    limit: SCAN_PARALLELISM,
    run: async ({ file, agentId }) => {
      const head = await readTranscriptHead(file, agentId).catch(() => null);
      if (head) heads.push(head);
    },
  });

  const cwds = [...new Set(heads.map((head) => head.cwd))];
  const projectsByCwd = new Map<string, ResolvedProject>();
  await runWithParallelism({
    items: cwds,
    limit: SCAN_PARALLELISM,
    run: async (cwd) => {
      projectsByCwd.set(cwd, await resolveProject({ cwd, homeDir, scratchRoots }));
    },
  });

  const classified = heads.map((head) => ({
    head,
    project: projectsByCwd.get(head.cwd) ?? { kind: ProjectKind.NotARepository },
  }));
  const firstActivity = heads.reduce(
    (earliest, head) => Math.min(earliest, head.startedAt.getTime()),
    Number.POSITIVE_INFINITY,
  );
  return {
    repositories: toRepositoryGroups(classified),
    notARepositorySessionCount: countSessions(classified, ProjectKind.NotARepository),
    assessmentSessionCount: countSessions(classified, ProjectKind.Assessment),
    firstActivityAt: heads.length === 0 ? null : new Date(firstActivity),
  };
}
