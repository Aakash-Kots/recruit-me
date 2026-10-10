// Deploy the demo stack: `server` ships the Hono + Inngest server to Cloud Run
// (project hire-telos), `web` ships the Next.js app to Vercel at app.hiretelos.com.
// Both read secrets from .env.cloudrun.local (gitignored, same keys as
// .env.example); the stack's own public origins are filled in here.

import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseEnvFile } from "dotenv";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum DeployTarget {
  Server = "server",
  Web = "web",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnvVars = Record<string, string>;

type CleanupPolicy = {
  name: string;
  action: { type: "Keep" | "Delete" };
  mostRecentVersions?: { keepCount: number };
  condition?: { tagState: "any" };
};

type RunCommandInput = {
  command: string[];
  /** Piped to stdin, so secrets never appear in the process list. */
  stdin?: string;
  /** A failure that only means "already exists" is fine to ignore. */
  allowFailure?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENV_FILE = ".env.cloudrun.local";

const GCP_PROJECT_ID = "hire-telos";
// us-east4 (Ashburn) sits next to the Supabase project in AWS us-east-1.
const GCP_REGION = "us-east4";
const CLOUD_RUN_SERVICE = "telos-api";
// Cloud Run's deterministic service URL: <service>-<project number>.<region>.run.app.
const API_ORIGIN = `https://${CLOUD_RUN_SERVICE}-1061441270634.${GCP_REGION}.run.app`;
// `gcloud run deploy --source` pushes every build into this repository.
const SOURCE_DEPLOY_REPOSITORY = "cloud-run-source-deploy";
// Artifact Registry's free tier is 0.5 GB and one image is ~360 MB.
const IMAGES_KEPT = 2;

const VERCEL_SCOPE = "aakashs-projects-20dcb204";
const VERCEL_PROJECT = "telos-app";
const APP_DOMAIN = "app.hiretelos.com";
const APP_ORIGIN = `https://${APP_DOMAIN}`;

// Dev-stack knobs that must not reach a deploy; Cloud Run reserves PORT outright.
const OMITTED_KEYS = [
  "PORT",
  "INNGEST_DEV",
  "INNGEST_BASE_URL",
  "GITHUB_APP_WEBHOOK_PROXY_URL",
  "SKIP_ENV_VALIDATION",
];

const LOCAL_ORIGIN_PATTERN = /localhost|127\.0\.0\.1/;

// One instance holds every copilot and call socket in memory, and request-based
// billing keeps idle time free; an hour is Cloud Run's longest socket lifetime.
const CLOUD_RUN_FLAGS = [
  "--allow-unauthenticated",
  "--execution-environment=gen2",
  "--min-instances=0",
  "--max-instances=1",
  "--cpu=1",
  "--memory=1Gi",
  "--concurrency=250",
  "--timeout=3600",
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Run a CLI with stderr streamed through, returning its trimmed stdout. */
async function runCommand({
  command,
  stdin,
  allowFailure = false,
}: RunCommandInput): Promise<string> {
  const proc = Bun.spawn(command, {
    stdin: stdin === undefined ? "ignore" : new TextEncoder().encode(stdin),
    stdout: "pipe",
    stderr: "inherit",
  });
  const stdout = await new Response(proc.stdout).text();
  if ((await proc.exited) !== 0 && !allowFailure) {
    throw new Error(`${command.slice(0, 4).join(" ")} failed: ${stdout}`);
  }
  return stdout.trim();
}

/** Fail before a build if the deployed app would reject its env at boot. */
async function validateEnv(vars: EnvVars): Promise<void> {
  const proc = Bun.spawn(["bun", "--no-env-file", "src/env.ts"], {
    env: { ...vars, PATH: process.env.PATH ?? "" },
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await proc.exited) !== 0) {
    throw new Error(`${ENV_FILE} fails src/env.ts validation (see above)`);
  }
}

async function buildDeployEnv(): Promise<EnvVars> {
  const envFile = Bun.file(ENV_FILE);
  if (!(await envFile.exists())) {
    throw new Error(
      `${ENV_FILE} not found: copy .env.example to it and fill in production values`,
    );
  }
  const fileVars = parseEnvFile(await envFile.text());

  // src/env.ts reads an empty value as unset, and Vercel rejects one outright.
  // Without a reachable Redis every consumer falls back to in-process state.
  const keptVars = Object.entries(fileVars).filter(
    ([key, value]) =>
      value !== "" &&
      !OMITTED_KEYS.includes(key) &&
      !(key === "REDIS_URL" && LOCAL_ORIGIN_PATTERN.test(value)),
  );
  const deployEnv: EnvVars = {
    ...Object.fromEntries(keptVars),
    BETTER_AUTH_URL: APP_ORIGIN,
    FRONTEND_URL: APP_ORIGIN,
    NEXT_PUBLIC_APP_URL: APP_ORIGIN,
    NEXT_PUBLIC_API_URL: API_ORIGIN,
    WORKBENCH_API_PUBLIC_URL: API_ORIGIN,
    // Behind Cloud Run's proxy the request URL reads http://; Inngest must call https.
    INNGEST_SERVE_HOST: API_ORIGIN,
  };

  const localKeys = Object.entries(deployEnv)
    .filter(([, value]) => LOCAL_ORIGIN_PATTERN.test(value))
    .map(([key]) => key);
  if (localKeys.length > 0) {
    throw new Error(
      `${ENV_FILE} still points at localhost: ${localKeys.join(", ")}`,
    );
  }
  await validateEnv(deployEnv);
  return deployEnv;
}

/** Keep only the newest images, so repeated deploys stay inside the free storage tier. */
async function pruneOldImages(workDir: string): Promise<void> {
  const policies: CleanupPolicy[] = [
    {
      name: "keep-recent",
      action: { type: "Keep" },
      mostRecentVersions: { keepCount: IMAGES_KEPT },
    },
    {
      name: "delete-rest",
      action: { type: "Delete" },
      condition: { tagState: "any" },
    },
  ];
  const policyPath = join(workDir, "cleanup-policy.json");
  await writeFile(policyPath, JSON.stringify(policies));
  await runCommand({
    command: [
      "gcloud",
      "artifacts",
      "repositories",
      "set-cleanup-policies",
      SOURCE_DEPLOY_REPOSITORY,
      `--project=${GCP_PROJECT_ID}`,
      `--location=${GCP_REGION}`,
      `--policy=${policyPath}`,
      "--no-dry-run",
      "--quiet",
    ],
  });
}

/** Ask the deployed handler to register its functions with Inngest Cloud. */
async function syncInngest(): Promise<void> {
  const response = await fetch(new URL("/api/inngest", API_ORIGIN), {
    method: "PUT",
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Inngest sync failed (${response.status}): ${body}`);
  }
  console.log(`[deploy] Inngest synced: ${body}`);
}

async function deployServer(deployEnv: EnvVars): Promise<void> {
  // The env file holds secrets, so it lives owner-only and only for the deploy.
  const workDir = await mkdtemp(join(tmpdir(), "telos-deploy-"));
  try {
    const envVarsPath = join(workDir, "env.json");
    await writeFile(envVarsPath, JSON.stringify(deployEnv));
    await chmod(envVarsPath, 0o600);

    console.log(`[deploy] Building ${CLOUD_RUN_SERVICE} for ${API_ORIGIN}`);
    await runCommand({
      command: [
        "gcloud",
        "run",
        "deploy",
        CLOUD_RUN_SERVICE,
        "--source=.",
        `--project=${GCP_PROJECT_ID}`,
        `--region=${GCP_REGION}`,
        `--env-vars-file=${envVarsPath}`,
        ...CLOUD_RUN_FLAGS,
        "--quiet",
      ],
    });
    await pruneOldImages(workDir);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }

  await syncInngest();
  console.log(`[deploy] Live at ${API_ORIGIN} (health: ${API_ORIGIN}/health)`);
}

async function deployWeb(deployEnv: EnvVars): Promise<void> {
  const scope = `--scope=${VERCEL_SCOPE}`;
  await runCommand({
    command: ["vercel", "project", "add", VERCEL_PROJECT, scope],
    allowFailure: true,
  });
  // `project add` leaves the preset on "Other", which serves public/ and 404s every route.
  await runCommand({
    command: [
      "vercel",
      "api",
      `/v9/projects/${VERCEL_PROJECT}`,
      "--method=PATCH",
      "--raw-field=framework=nextjs",
      "--silent",
      scope,
    ],
  });
  await runCommand({
    command: ["vercel", "link", "--yes", `--project=${VERCEL_PROJECT}`, scope],
  });

  console.log(
    `[deploy] Syncing ${Object.keys(deployEnv).length} production + preview env vars`,
  );
  for (const [key, value] of Object.entries(deployEnv)) {
    await runCommand({
      command: [
        "vercel",
        "env",
        "add",
        key,
        "production,preview",
        "--force",
        "--yes",
        scope,
      ],
      stdin: value,
    });
  }

  await runCommand({
    command: ["vercel", "domains", "add", APP_DOMAIN, VERCEL_PROJECT, scope],
    allowFailure: true,
  });
  const deploymentUrl = await runCommand({
    command: ["vercel", "deploy", "--prod", "--yes", scope],
  });
  console.log(`[deploy] Deployed ${deploymentUrl}, live at ${APP_ORIGIN}`);
}

// /////////////////////////////////////////////
/* Deploy */
// /////////////////////////////////////////////

const target = process.argv[2];
if (target !== DeployTarget.Server && target !== DeployTarget.Web) {
  throw new Error(
    `Usage: bun scripts/deploy/deploy.ts <${DeployTarget.Server}|${DeployTarget.Web}>`,
  );
}

const deployEnv = await buildDeployEnv();
if (target === DeployTarget.Server) {
  await deployServer(deployEnv);
} else {
  await deployWeb(deployEnv);
}

export {};
