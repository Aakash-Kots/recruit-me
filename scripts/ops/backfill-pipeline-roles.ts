// Gives every pipeline that predates the role column a role. Names a keyword
// places are settled locally; the rest go to a free model, names only, since a
// free endpoint may log what it is sent. Pass --dry-run to print without writing.
import { and, eq, isNull } from "drizzle-orm";
import { parseArgs } from "node:util";
import type OpenAI from "openai";
import { MODEL_PIPELINE_ROLE_BACKFILL } from "@/lib/constants/models";
import { MessageRole } from "@/lib/enums/ai";
import { PipelineRole } from "@/lib/enums/pipelines";
import { guessPipelineRole } from "@/lib/helpers/pipelines/guess-pipeline-role";
import { pipelineRoleClassificationSchema } from "@/lib/schemas";
import { openrouter } from "@/server/ai/openrouter";
import { db } from "@/server/db/client";
import { pipeline } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Where a pipeline's backfilled role came from, for the printed report. */
enum RoleSource {
  Keyword = "keyword",
  Model = "model",
  Default = "default",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UnclassifiedPipeline = {
  id: string;
  name: string;
};

type ResolvedPipelineRole = UnclassifiedPipeline & {
  role: PipelineRole;
  source: RoleSource;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Names per model call; small enough that one bad answer costs little. */
const MODEL_BATCH_SIZE = 50;

const CLASSIFIER_INSTRUCTIONS = [
  "You classify job pipelines by the kind of role they hire for.",
  `Allowed roles: ${Object.values(PipelineRole).join(", ")}.`,
  "Anything engineering related (software, infrastructure, QA, security, ML or data engineering, engineering management) is engineering.",
  "Use general only when no other role fits.",
  'Reply with JSON only: {"classifications":[{"pipelineId":"<id>","role":"<role>"}]}, one entry per pipeline.',
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Asked for JSON, a model can still wrap it in a code fence or a sentence, so the
// outermost object is cut out before parsing.
/** Ask the model for a role per pipeline, keyed by id; ids it skips are absent. */
async function classifyWithModel(
  batch: UnclassifiedPipeline[],
): Promise<Map<string, PipelineRole>> {
  const body: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
    model: MODEL_PIPELINE_ROLE_BACKFILL,
    messages: [
      { role: MessageRole.System, content: CLASSIFIER_INSTRUCTIONS },
      {
        role: MessageRole.User,
        content: JSON.stringify(
          batch.map((row) => ({ pipelineId: row.id, name: row.name })),
        ),
      },
    ],
  };
  const completion = await openrouter.chat.completions.create(body);
  const content = completion.choices[0]?.message.content ?? "";
  const json = content.slice(
    content.indexOf("{"),
    content.lastIndexOf("}") + 1,
  );
  const { classifications } = pipelineRoleClassificationSchema.parse(
    JSON.parse(json),
  );

  return new Map(
    classifications.map((entry) => [entry.pipelineId, entry.role]),
  );
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: { "dry-run": { type: "boolean" } },
  strict: true,
});
const isDryRun = values["dry-run"] === true;

const unclassified = await db
  .select({ id: pipeline.id, name: pipeline.name })
  .from(pipeline)
  .where(isNull(pipeline.role));

if (unclassified.length === 0) {
  console.log("Every pipeline already has a role.");
  process.exit(0);
}

const keywordResolved: ResolvedPipelineRole[] = unclassified
  .map((row) => ({
    ...row,
    role: guessPipelineRole(row.name),
    source: RoleSource.Keyword,
  }))
  .filter((row) => row.role !== PipelineRole.General);
const leftForModel = unclassified.filter(
  (row) => !keywordResolved.some((resolved) => resolved.id === row.id),
);

// A batch the model fails is left null rather than written as general, so a
// re-run retries it instead of freezing a guess nobody made.
const modelResolved: ResolvedPipelineRole[] = [];
for (let start = 0; start < leftForModel.length; start += MODEL_BATCH_SIZE) {
  const batch = leftForModel.slice(start, start + MODEL_BATCH_SIZE);
  try {
    const rolesById = await classifyWithModel(batch);
    modelResolved.push(
      ...batch.map((row) => {
        const role = rolesById.get(row.id);
        return role === undefined
          ? { ...row, role: PipelineRole.General, source: RoleSource.Default }
          : { ...row, role, source: RoleSource.Model };
      }),
    );
  } catch (error) {
    console.error(
      `Model batch of ${batch.length} failed, left unclassified: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

const resolved = [...keywordResolved, ...modelResolved];
for (const row of resolved) {
  console.log(`${row.name} → ${row.role} (${row.source})`);
}

if (isDryRun) {
  console.log(
    `\nDry run: ${resolved.length} of ${unclassified.length} would be written.`,
  );
  process.exit(0);
}

// Guarded on a null role, so a role somebody picked while this ran is kept.
for (const row of resolved) {
  await db
    .update(pipeline)
    .set({ role: row.role })
    .where(and(eq(pipeline.id, row.id), isNull(pipeline.role)));
}
console.log(
  `\nWrote ${resolved.length} of ${unclassified.length} pipeline roles.`,
);

export {};
