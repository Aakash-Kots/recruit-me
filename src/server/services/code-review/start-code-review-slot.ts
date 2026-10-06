import { and, eq } from "drizzle-orm";
import {
  CODE_REVIEW_AGENT_MAX_STEPS,
  CODE_REVIEW_CLONE_TIMEOUT_MS,
  CODE_REVIEW_MODEL_PROXY_PATH,
  CODE_REVIEW_OPENCODE_ENV,
  CODE_REVIEW_RUNNER_ROOT,
  CODE_REVIEW_SLOT_TIMEOUT_MS,
  CODE_REVIEW_SLOT_USERS,
} from "@/lib/constants/code-review";
import { MODEL_CODE_REVIEW } from "@/lib/constants/models";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  CodeReviewBaselineMissingError,
  CodeReviewCloneUnavailableError,
  ReviewSandboxConfigurationError,
  ReviewSandboxError,
} from "@/lib/errors/code-review";
import { ValidationError } from "@/lib/errors/common";
import { buildCodeReviewAgentPrompt } from "@/lib/helpers/assessment-evals/build-code-review-agent-prompt";
import { resolveCodeEvalProfile } from "@/lib/helpers/assessment-evals/resolve-code-eval-profile";
import { toAiKeyProviders } from "@/lib/helpers/ai-key/to-ai-key-providers";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import { toAssessmentCollectionReason } from "@/lib/helpers/assessments/to-assessment-collection-reason";
import { requireCodeAssessment } from "@/lib/helpers/assessments/require-code-assessment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { CodeReviewJob } from "@/lib/schemas";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import type {
  ReviewSandbox,
  StartedCodeReviewSlot,
} from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentEvalRun,
  role,
  roleAssessment,
} from "@/server/db/schema";
import { createInstallationToken } from "@/server/github/app-auth";
import { findAssessmentGithubContext } from "@/server/services/assessments/helpers";
import { mintEvalRunToken } from "@/server/services/assessment-evals/mint-eval-run-token";
import {
  toShellWord,
  toSlotUserCommand,
  toStderrTail,
} from "@/server/services/code-review/helpers";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartCodeReviewSlotInput = {
  sandbox: ReviewSandbox;
  run: ClaimedEvalRun;
  slotIndex: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// GitHub's answers when the submitted commit was force-pushed away or the repo
// is gone; a retry can't bring either back.
const CLONE_UNAVAILABLE_PATTERN = /not our ref|repository not found/i;

const CLONE_SECRET_ENV_NAMES = [
  "GIT_CONFIG_COUNT",
  "GIT_CONFIG_KEY_0",
  "GIT_CONFIG_VALUE_0",
];
const RUNNER_SECRET_ENV_NAMES = ["REVIEW_RUN_TOKEN", "REVIEW_PROXY_URL"];

// A lazy blob fetch after the clone's auth is gone must fail, not prompt, and no
// system git config or pager may run candidate-controlled programs.
const GIT_SAFETY_ENVS = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_PAGER: "cat",
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Both tokens live only in this function's scope and one command's env: the
// GitHub token in the clone's, the run token in the runner's.
/** Clone a claimed run's submission into one slot of a review VM and launch its reviewer. */
export async function startCodeReviewSlot({
  sandbox,
  run,
  slotIndex,
  database = db,
}: StartCodeReviewSlotInput): Promise<StartedCodeReviewSlot> {
  const slotUser = CODE_REVIEW_SLOT_USERS[slotIndex];
  if (slotUser === undefined) {
    throw new ValidationError(`A review VM has no slot ${slotIndex}`);
  }
  if (env.WORKBENCH_API_PUBLIC_URL === undefined) {
    throw new ReviewSandboxConfigurationError(
      "WORKBENCH_API_PUBLIC_URL is not set, so the reviewer cannot reach the model proxy",
    );
  }

  // The attempt's own format, limit and environment were pinned at issue, so they
  // win over the role assessment's current settings.
  const [reviewed] = await database
    .select({
      title: roleAssessment.title,
      body: roleAssessment.body,
      stackTags: roleAssessment.stackTags,
      expectedHours: roleAssessment.expectedHours,
      roleName: role.name,
      format: assessment.format,
      timeLimitMinutes: assessment.timeLimitMinutes,
      startedAt: assessment.startedAt,
      submittedAt: assessment.submittedAt,
      collectionReason: assessment.collectionReason,
      kind: assessment.kind,
      environment: assessment.environment,
      aiKeyProviders: assessment.aiKeyProviders,
      successCriteria: assessment.successCriteria,
      codeTaskType: assessment.codeTaskType,
      codeTaskReference: assessment.codeTaskReference,
    })
    .from(assessment)
    .innerJoin(
      roleAssessment,
      eq(roleAssessment.id, assessment.roleAssessmentId),
    )
    .innerJoin(role, eq(role.id, roleAssessment.roleId))
    .where(eq(assessment.id, run.assessmentId))
    .limit(1);
  if (reviewed === undefined) throw new AssessmentNotFoundError();

  const github = await findAssessmentGithubContext({
    assessmentId: run.assessmentId,
    database,
  });
  if (github === null) {
    throw new CodeReviewCloneUnavailableError(
      "The assessment has no provisioned repository",
    );
  }
  const { baselineSha, fullName } = github.repository;
  if (baselineSha === null) throw new CodeReviewBaselineMissingError();

  const paths = buildCodeReviewSlotPaths(slotIndex);
  const prepared = await sandbox.run({
    command: [
      `rm -rf ${paths.root}`,
      `mkdir -p ${paths.repo} ${paths.out} ${paths.xdg} ${paths.quarantine}`,
      `chown -R ${slotUser}:${slotUser} ${paths.root}`,
      `chmod 700 ${paths.root}`,
    ].join(" && "),
    user: "root",
    timeoutMs: CODE_REVIEW_CLONE_TIMEOUT_MS,
  });
  if (prepared.exitCode !== 0) {
    throw new ReviewSandboxError(
      `The review slot could not be prepared: ${toStderrTail(prepared.stderr)}`,
    );
  }

  const githubToken = await createInstallationToken({
    installationId: github.installationId,
    repositoryNames: [splitRepositoryFullName(fullName).repositoryName],
    permissions: { contents: "read" },
  });
  const cloneEnvs = {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${githubToken}`).toString("base64")}`,
  };
  const clone = await sandbox.run({
    command: toSlotUserCommand({
      slotUser,
      preservedEnvNames: CLONE_SECRET_ENV_NAMES,
      plainEnvs: GIT_SAFETY_ENVS,
      command: [
        `${CODE_REVIEW_RUNNER_ROOT}/clone.sh`,
        toShellWord(fullName),
        toShellWord(baselineSha),
        toShellWord(run.headSha),
        paths.repo,
      ].join(" "),
    }),
    envs: cloneEnvs,
    user: "root",
    timeoutMs: CODE_REVIEW_CLONE_TIMEOUT_MS,
  });
  if (clone.exitCode !== 0) {
    const tail = toStderrTail(clone.stderr);
    throw CLONE_UNAVAILABLE_PATTERN.test(clone.stderr)
      ? new CodeReviewCloneUnavailableError(
          `The submission could not be fetched: ${tail}`,
        )
      : new ReviewSandboxError(`The submission could not be cloned: ${tail}`);
  }

  const codeTaskType = toCodeTaskType(reviewed.codeTaskType);
  const prompt = buildCodeReviewAgentPrompt({
    briefTitle: reviewed.title,
    briefBody: reviewed.body,
    successCriteria: reviewed.successCriteria,
    codeTaskType,
    codeTaskReference: reviewed.codeTaskReference,
    baselineSha,
    headSha: run.headSha,
    assessment: {
      roleName: reviewed.roleName,
      stackTags: reviewed.stackTags,
      format: toAssessmentFormat(reviewed.format),
      timeLimitMinutes: reviewed.timeLimitMinutes,
      expectedHours: reviewed.expectedHours,
      startedAt: reviewed.startedAt,
      submittedAt: reviewed.submittedAt,
      collectionReason: toAssessmentCollectionReason(reviewed.collectionReason),
      environment: requireCodeAssessment(reviewed).environment,
      aiKeyProviders: toAiKeyProviders(reviewed.aiKeyProviders),
    },
  });
  const job: CodeReviewJob = {
    runId: run.runId,
    attempt: run.attempt,
    baselineSha,
    headSha: run.headSha,
    userPrompt: prompt.user,
    model: MODEL_CODE_REVIEW,
    maxSteps: CODE_REVIEW_AGENT_MAX_STEPS,
    criterionIds:
      reviewed.successCriteria?.map((criterion) => criterion.id) ?? [],
    dimensionKeys: resolveCodeEvalProfile(codeTaskType).dimensions.map(
      (dimension) => dimension.key,
    ),
    deadlineAt: new Date(
      Date.now() + CODE_REVIEW_SLOT_TIMEOUT_MS,
    ).toISOString(),
  };
  await sandbox.writeFile({
    path: paths.systemFile,
    content: prompt.system,
    user: slotUser,
  });
  await sandbox.writeFile({
    path: paths.jobFile,
    content: JSON.stringify(job),
    user: slotUser,
  });

  const runToken = await mintEvalRunToken({
    runId: run.runId,
    attempt: run.attempt,
    database,
  });
  const publicUrl = env.WORKBENCH_API_PUBLIC_URL.replace(/\/+$/, "");
  await sandbox.launch({
    command: `${toSlotUserCommand({
      slotUser,
      preservedEnvNames: RUNNER_SECRET_ENV_NAMES,
      plainEnvs: {
        ...CODE_REVIEW_OPENCODE_ENV,
        ...GIT_SAFETY_ENVS,
        HOME: paths.xdg,
        XDG_CONFIG_HOME: `${paths.xdg}/config`,
        XDG_DATA_HOME: `${paths.xdg}/data`,
        XDG_CACHE_HOME: `${paths.xdg}/cache`,
        XDG_STATE_HOME: `${paths.xdg}/state`,
      },
      command: `${CODE_REVIEW_RUNNER_ROOT}/bun/bin/bun ${CODE_REVIEW_RUNNER_ROOT}/runner.js --slot ${slotIndex}`,
    })} >> ${paths.out}/runner.log 2>&1`,
    cwd: paths.repo,
    envs: {
      REVIEW_RUN_TOKEN: runToken,
      REVIEW_PROXY_URL: `${publicUrl}${CODE_REVIEW_MODEL_PROXY_PATH}`,
    },
    user: "root",
    timeoutMs: 0,
  });

  await database
    .update(assessmentEvalRun)
    .set({ providerSandboxId: sandbox.providerSandboxId })
    .where(
      and(
        eq(assessmentEvalRun.id, run.runId),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
        eq(assessmentEvalRun.attempt, run.attempt),
      ),
    );

  return { runId: run.runId, attempt: run.attempt, slotIndex };
}
