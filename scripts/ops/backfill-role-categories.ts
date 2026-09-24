// Gives every role that predates the category column a category. Names a keyword
// places are settled locally; the rest go to a free model, names only, since a
// free endpoint may log what it is sent. Pass --dry-run to print without writing.
import { and, eq, isNull } from "drizzle-orm";
import { parseArgs } from "node:util";
import type OpenAI from "openai";
import { MODEL_ROLE_CATEGORY_BACKFILL } from "@/lib/constants/models";
import { MessageRole } from "@/lib/enums/ai";
import { RoleCategory } from "@/lib/enums/roles";
import { guessRoleCategory } from "@/lib/helpers/roles/guess-role-category";
import { roleCategoryClassificationSchema } from "@/lib/schemas";
import { openrouter } from "@/server/ai/openrouter";
import { db } from "@/server/db/client";
import { role } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Where a role's backfilled category came from, for the printed report. */
enum CategorySource {
  Keyword = "keyword",
  Model = "model",
  Default = "default",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UnclassifiedRole = {
  id: string;
  name: string;
};

type ResolvedCategory = UnclassifiedRole & {
  category: RoleCategory;
  source: CategorySource;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Names per model call; small enough that one bad answer costs little. */
const MODEL_BATCH_SIZE = 50;

const CLASSIFIER_INSTRUCTIONS = [
  "You classify open job roles by the kind of work they hire for.",
  `Allowed categories: ${Object.values(RoleCategory).join(", ")}.`,
  "Anything engineering related (software, infrastructure, QA, security, ML or data engineering, engineering management) is engineering.",
  "Use general only when no other category fits.",
  'Reply with JSON only: {"classifications":[{"roleId":"<id>","category":"<category>"}]}, one entry per role.',
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Asked for JSON, a model can still wrap it in a code fence or a sentence, so the
// outermost object is cut out before parsing.
/** Ask the model for a category per role, keyed by id; ids it skips are absent. */
async function classifyWithModel(
  batch: UnclassifiedRole[],
): Promise<Map<string, RoleCategory>> {
  const body: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
    model: MODEL_ROLE_CATEGORY_BACKFILL,
    messages: [
      { role: MessageRole.System, content: CLASSIFIER_INSTRUCTIONS },
      {
        role: MessageRole.User,
        content: JSON.stringify(
          batch.map((row) => ({ roleId: row.id, name: row.name })),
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
  const { classifications } = roleCategoryClassificationSchema.parse(
    JSON.parse(json),
  );

  return new Map(
    classifications.map((entry) => [entry.roleId, entry.category]),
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
  .select({ id: role.id, name: role.name })
  .from(role)
  .where(isNull(role.category));

if (unclassified.length === 0) {
  console.log("Every role already has a category.");
  process.exit(0);
}

const keywordResolved: ResolvedCategory[] = unclassified
  .map((row) => ({
    ...row,
    category: guessRoleCategory(row.name),
    source: CategorySource.Keyword,
  }))
  .filter((row) => row.category !== RoleCategory.General);
const leftForModel = unclassified.filter(
  (row) => !keywordResolved.some((resolved) => resolved.id === row.id),
);

// A batch the model fails is left null rather than written as general, so a
// re-run retries it instead of freezing a guess nobody made.
const modelResolved: ResolvedCategory[] = [];
for (let start = 0; start < leftForModel.length; start += MODEL_BATCH_SIZE) {
  const batch = leftForModel.slice(start, start + MODEL_BATCH_SIZE);
  try {
    const categoriesById = await classifyWithModel(batch);
    modelResolved.push(
      ...batch.map((row) => {
        const category = categoriesById.get(row.id);
        return category === undefined
          ? { ...row, category: RoleCategory.General, source: CategorySource.Default }
          : { ...row, category, source: CategorySource.Model };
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
  console.log(`${row.name} → ${row.category} (${row.source})`);
}

if (isDryRun) {
  console.log(
    `\nDry run: ${resolved.length} of ${unclassified.length} would be written.`,
  );
  process.exit(0);
}

// Guarded on a null category, so a category somebody picked while this ran is kept.
for (const row of resolved) {
  await db
    .update(role)
    .set({ category: row.category })
    .where(and(eq(role.id, row.id), isNull(role.category)));
}
console.log(
  `\nWrote ${resolved.length} of ${unclassified.length} role categories.`,
);

export {};
