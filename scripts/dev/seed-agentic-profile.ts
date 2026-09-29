// Fills one candidate's agentic profile page with what the CLI would produce:
// three devices (recent, stale, revoked), projects in every review state, a
// month of sessions and one placeholder transcript object per session, so every
// state of /dashboard/agentic-profile can be seen without a connected machine.
// Seeded devices carry a SEED_NONCE_PREFIX nonce and seeded projects a key from
// the fixed list below, so a re-run (or --reset alone) removes exactly what an
// earlier run wrote and never the candidate's real rows.
//
//   bun run dev:seed-agentic-profile --email <candidate email>            reset, then seed
//   bun run dev:seed-agentic-profile --email <candidate email> --reset    reset only
import { and, eq, inArray, like, or } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { AGENTIC_TRANSCRIPT_CONTENT_TYPE } from "@/lib/constants/agentic-profile";
import {
  AgenticCaptureConsentVersion,
  AgenticCaptureProjectStatus,
  AgenticCaptureSessionSource,
} from "@/lib/enums/agentic-profile";
import { buildAgenticTranscriptStorageKey } from "@/lib/helpers/agentic-profile/build-agentic-transcript-storage-key";
import { db } from "@/server/db/client";
import {
  agenticCaptureDevice,
  agenticCaptureProject,
  agenticCaptureSession,
  user,
} from "@/server/db/schema";
import { deleteAgenticProjectData } from "@/server/services/agentic-profile/delete-agentic-project-data";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";
import { uploadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SeedDevice = {
  hostname: string;
  platform: string;
  connectedDaysAgo: number;
  lastSeenMinutesAgo: number;
  /** Null for a device that is still connected. */
  revokedDaysAgo: number | null;
};

type SeedSession = {
  /** Days before now the session's last event landed. */
  daysAgo: number;
  promptCount: number;
  source: AgenticCaptureSessionSource;
  /** An index into SEED_DEVICES. */
  device: number;
  /** Whether a sub-agent transcript row sits beside it. */
  hasSubAgent: boolean;
};

type SeedProject = {
  /** The repo under github.com/kismet-seed/; null for the `local:` project. */
  repo: string | null;
  displayName: string;
  status: AgenticCaptureProjectStatus;
  sessions: SeedSession[];
};

type SeedSessionRow = typeof agenticCaptureSession.$inferInsert & {
  id: string;
};

type BuildSessionRowsInput = {
  candidateProfileId: string;
  projectId: string;
  session: SeedSession;
  deviceId: string | null;
  now: Date;
};

type StatusChangedAtInput = {
  status: AgenticCaptureProjectStatus;
  createdAt: Date;
  now: Date;
};

type SeedProjectsInput = {
  candidateProfileId: string;
  /** Seeded device ids, in SEED_DEVICES order. */
  deviceIds: readonly string[];
  now: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SEED_NONCE_PREFIX = "seed:";

const SEED_REMOTE_HOST = "github.com/kismet-seed";

const SEED_LOCAL_PROJECT_KEY = `local:${createHash("sha256").update("kismet-seed/scratch").digest("hex")}`;

const SEED_PLACEHOLDER_BODY = new TextEncoder().encode('{"seed":true}\n');

const SEED_CLAUDE_VERSION = "2.1.4";

const SEED_MODEL = "claude-opus-5-5";

const MINUTE_MS = 60 * 1000;

const DAY_MS = 24 * 60 * MINUTE_MS;

// Made-up but plausible per-prompt sizes, so counts and offsets agree.
const SOURCE_BYTES_PER_PROMPT = 14_000;
const CONDENSED_RATIO = 8;
const RECORDS_PER_PROMPT = 9;
const TOOL_USES_PER_PROMPT = 4;
const SESSION_MINUTES_PER_PROMPT = 3;

const EXCLUDED_DAYS_AGO = 5;

const SEED_DEVICES: SeedDevice[] = [
  {
    hostname: "alexs-macbook-pro",
    platform: "darwin",
    connectedDaysAgo: 30,
    lastSeenMinutesAgo: 4,
    revokedDaysAgo: null,
  },
  {
    hostname: "dev-box",
    platform: "linux",
    connectedDaysAgo: 45,
    lastSeenMinutesAgo: 21 * 24 * 60,
    revokedDaysAgo: null,
  },
  {
    hostname: "old-thinkpad",
    platform: "win32",
    connectedDaysAgo: 60,
    lastSeenMinutesAgo: 35 * 24 * 60,
    revokedDaysAgo: 34,
  },
];

const SEED_PROJECTS: SeedProject[] = [
  {
    repo: "payments-api",
    displayName: "kismet-seed/payments-api",
    // Pending projects were only announced: their transcripts wait on the machine until Keep.
    status: AgenticCaptureProjectStatus.Pending,
    sessions: [],
  },
  {
    repo: "infra-scripts",
    displayName: "kismet-seed/infra-scripts",
    status: AgenticCaptureProjectStatus.Pending,
    sessions: [],
  },
  {
    repo: "web-dashboard",
    displayName: "kismet-seed/web-dashboard",
    status: AgenticCaptureProjectStatus.Included,
    sessions: [
      {
        daysAgo: 0,
        promptCount: 7,
        source: AgenticCaptureSessionSource.Live,
        device: 0,
        hasSubAgent: false,
      },
      {
        daysAgo: 1,
        promptCount: 12,
        source: AgenticCaptureSessionSource.Live,
        device: 0,
        hasSubAgent: false,
      },
      {
        daysAgo: 2,
        promptCount: 18,
        source: AgenticCaptureSessionSource.Live,
        device: 0,
        hasSubAgent: true,
      },
      {
        daysAgo: 6,
        promptCount: 9,
        source: AgenticCaptureSessionSource.Live,
        device: 0,
        hasSubAgent: false,
      },
      {
        daysAgo: 12,
        promptCount: 22,
        source: AgenticCaptureSessionSource.Backfill,
        device: 0,
        hasSubAgent: false,
      },
      {
        daysAgo: 19,
        promptCount: 5,
        source: AgenticCaptureSessionSource.Backfill,
        device: 0,
        hasSubAgent: false,
      },
      {
        daysAgo: 27,
        promptCount: 14,
        source: AgenticCaptureSessionSource.Backfill,
        device: 0,
        hasSubAgent: false,
      },
    ],
  },
  {
    repo: "cli-tools",
    displayName: "kismet-seed/cli-tools",
    status: AgenticCaptureProjectStatus.Included,
    sessions: [
      {
        daysAgo: 3,
        promptCount: 4,
        source: AgenticCaptureSessionSource.Live,
        device: 1,
        hasSubAgent: false,
      },
      {
        daysAgo: 9,
        promptCount: 6,
        source: AgenticCaptureSessionSource.Backfill,
        device: 1,
        hasSubAgent: false,
      },
      {
        daysAgo: 23,
        promptCount: 11,
        source: AgenticCaptureSessionSource.Backfill,
        device: 1,
        hasSubAgent: false,
      },
    ],
  },
  {
    repo: "ml-experiments",
    displayName: "kismet-seed/ml-experiments",
    status: AgenticCaptureProjectStatus.Included,
    sessions: [
      {
        daysAgo: 29,
        promptCount: 3,
        source: AgenticCaptureSessionSource.Backfill,
        device: 2,
        hasSubAgent: false,
      },
    ],
  },
  {
    repo: "client-work",
    displayName: "kismet-seed/client-work",
    status: AgenticCaptureProjectStatus.Excluded,
    sessions: [],
  },
  {
    repo: null,
    displayName: "scratch",
    status: AgenticCaptureProjectStatus.Included,
    sessions: [
      {
        daysAgo: 4,
        promptCount: 2,
        source: AgenticCaptureSessionSource.Live,
        device: 0,
        hasSubAgent: false,
      },
      {
        daysAgo: 16,
        promptCount: 8,
        source: AgenticCaptureSessionSource.Backfill,
        device: 0,
        hasSubAgent: false,
      },
    ],
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function daysAgo(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

// Pending has not been decided; a backfilled project was ticked when it arrived.
function toStatusChangedAt(input: StatusChangedAtInput): Date | null {
  switch (input.status) {
    case AgenticCaptureProjectStatus.Pending:
      return null;
    case AgenticCaptureProjectStatus.Excluded:
      return daysAgo(input.now, EXCLUDED_DAYS_AGO);
    case AgenticCaptureProjectStatus.Included:
      return input.createdAt;
  }
}

function toProjectKey(project: SeedProject): string {
  return project.repo === null
    ? SEED_LOCAL_PROJECT_KEY
    : `${SEED_REMOTE_HOST}/${project.repo}`;
}

/** Delete every seeded project (storage first, then rows) and every seeded device. */
async function resetSeed(candidateProfileId: string): Promise<void> {
  const seededProjects = await db
    .select({ id: agenticCaptureProject.id })
    .from(agenticCaptureProject)
    .where(
      and(
        eq(agenticCaptureProject.candidateProfileId, candidateProfileId),
        or(
          like(agenticCaptureProject.projectKey, `${SEED_REMOTE_HOST}/%`),
          eq(agenticCaptureProject.projectKey, SEED_LOCAL_PROJECT_KEY),
        ),
      ),
    );

  for (const project of seededProjects) {
    await deleteAgenticProjectData({
      candidateProfileId,
      projectId: project.id,
    });
  }
  if (seededProjects.length > 0) {
    await db.delete(agenticCaptureProject).where(
      inArray(
        agenticCaptureProject.id,
        seededProjects.map((project) => project.id),
      ),
    );
  }

  const removedDevices = await db
    .delete(agenticCaptureDevice)
    .where(
      and(
        eq(agenticCaptureDevice.candidateProfileId, candidateProfileId),
        like(agenticCaptureDevice.setupNonce, `${SEED_NONCE_PREFIX}%`),
      ),
    )
    .returning({ id: agenticCaptureDevice.id });

  console.log(
    `Reset: removed ${seededProjects.length} seeded projects and ${removedDevices.length} seeded devices.`,
  );
}

/** Insert the seeded devices and return their ids in SEED_DEVICES order. */
async function seedDevices(
  candidateProfileId: string,
  now: Date,
): Promise<string[]> {
  const rows = await db
    .insert(agenticCaptureDevice)
    .values(
      SEED_DEVICES.map((device) => ({
        candidateProfileId,
        tokenHash: randomBytes(32).toString("hex"),
        setupNonce: `${SEED_NONCE_PREFIX}${crypto.randomUUID()}`,
        consentVersion: AgenticCaptureConsentVersion.V1,
        hostname: device.hostname,
        platform: device.platform,
        cliVersion: "0.1.0",
        createdAt: daysAgo(now, device.connectedDaysAgo),
        lastSeenAt: new Date(
          now.getTime() - device.lastSeenMinutesAgo * MINUTE_MS,
        ),
        revokedAt:
          device.revokedDaysAgo === null
            ? null
            : daysAgo(now, device.revokedDaysAgo),
      })),
    )
    .returning({ id: agenticCaptureDevice.id });

  return rows.map((row) => row.id);
}

/** A seeded session's main transcript row, and its sub-agent row when it has one. */
function buildSessionRows(input: BuildSessionRowsInput): SeedSessionRow[] {
  const { session, now } = input;
  const lastEventAt = daysAgo(now, session.daysAgo);
  const firstEventAt = new Date(
    lastEventAt.getTime() -
      session.promptCount * SESSION_MINUTES_PER_PROMPT * MINUTE_MS,
  );
  const claudeSessionId = crypto.randomUUID();
  const base = {
    candidateProfileId: input.candidateProfileId,
    projectId: input.projectId,
    deviceId: input.deviceId,
    claudeSessionId,
    source: session.source,
    claudeVersion: SEED_CLAUDE_VERSION,
    model: SEED_MODEL,
    firstEventAt,
    lastEventAt,
  };
  const withCounts = (promptCount: number) => ({
    acknowledgedOffset: promptCount * SOURCE_BYTES_PER_PROMPT,
    condensedBytes: Math.round(
      (promptCount * SOURCE_BYTES_PER_PROMPT) / CONDENSED_RATIO,
    ),
    recordCount: promptCount * RECORDS_PER_PROMPT,
    promptCount,
    toolUseCount: promptCount * TOOL_USES_PER_PROMPT,
  });

  const main = {
    ...base,
    ...withCounts(session.promptCount),
    id: crypto.randomUUID(),
    agentId: "",
  };
  if (!session.hasSubAgent) return [main];

  // A sub-agent's prompts are the ones its parent handed it.
  const subAgent = {
    ...base,
    ...withCounts(Math.max(1, Math.floor(session.promptCount / 4))),
    id: crypto.randomUUID(),
    agentId: `agent-${randomBytes(4).toString("hex")}`,
  };
  return [main, subAgent];
}

/** Insert the seeded projects, their sessions, and one placeholder object per session. */
async function seedProjects(input: SeedProjectsInput): Promise<void> {
  const { candidateProfileId, deviceIds, now } = input;
  let sessionTotal = 0;

  for (const project of SEED_PROJECTS) {
    const oldestDays = Math.max(
      0,
      ...project.sessions.map((session) => session.daysAgo),
    );
    const createdAt = daysAgo(now, oldestDays + 1);
    const [projectRow] = await db
      .insert(agenticCaptureProject)
      .values({
        candidateProfileId,
        projectKey: toProjectKey(project),
        displayName: project.displayName,
        gitRemote:
          project.repo === null ? null : `${SEED_REMOTE_HOST}/${project.repo}`,
        status: project.status,
        statusChangedAt: toStatusChangedAt({
          status: project.status,
          createdAt,
          now,
        }),
        createdAt,
      })
      .returning({ id: agenticCaptureProject.id });
    if (projectRow === undefined)
      throw new Error(`Failed to insert ${project.displayName}.`);

    const sessionRows = project.sessions.flatMap((session) =>
      buildSessionRows({
        candidateProfileId,
        projectId: projectRow.id,
        session,
        deviceId: deviceIds[session.device] ?? null,
        now,
      }),
    );
    if (sessionRows.length === 0) continue;

    await db.insert(agenticCaptureSession).values(sessionRows);
    await Promise.all(
      sessionRows.map((row) =>
        uploadObject({
          key: buildAgenticTranscriptStorageKey({
            candidateProfileId,
            sessionId: row.id,
            fromOffset: 0,
          }),
          body: SEED_PLACEHOLDER_BODY,
          contentType: AGENTIC_TRANSCRIPT_CONTENT_TYPE,
        }),
      ),
    );
    sessionTotal += sessionRows.length;
  }

  console.log(
    `Seeded ${SEED_PROJECTS.length} projects and ${sessionTotal} sessions, each with a placeholder transcript object.`,
  );
}

// /////////////////////////////////////////////
/* Main */
// /////////////////////////////////////////////

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      reset: { type: "boolean", default: false },
    },
  });
  if (values.email === undefined) {
    throw new Error("Pass --email <address> to name the candidate to seed.");
  }

  const [account] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, values.email.trim().toLowerCase()))
    .limit(1);
  if (account === undefined)
    throw new Error(`No account with email ${values.email}.`);

  const profile = await ensureCandidateProfile({ userId: account.id });

  await resetSeed(profile.id);
  if (values.reset) return;

  const now = new Date();
  const deviceIds = await seedDevices(profile.id, now);
  console.log(`Seeded ${deviceIds.length} devices.`);
  await seedProjects({ candidateProfileId: profile.id, deviceIds, now });

  console.log("Done. Open /dashboard/agentic-profile.");
}

await main();
process.exit(0);
