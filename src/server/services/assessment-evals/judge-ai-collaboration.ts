import { AI_COLLABORATION_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { EvalNoSessionDigestsError } from "@/lib/errors/assessment-evals";
import { buildAiCollaborationMessages } from "@/lib/helpers/assessment-evals/build-ai-collaboration-messages";
import { aiCollaborationJudgeOutputSchema } from "@/lib/schemas";
import type {
  AiCollaborationSessionCounts,
  AiCollaborationSessionOutcome,
  EvalJudgement,
} from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadAiCollaborationInputs } from "@/server/services/assessment-evals/load-ai-collaboration-inputs";
import { runEvidenceKeyJudge } from "@/server/services/assessment-evals/run-evidence-key-judge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeAiCollaborationInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  /** Every session the run tried to digest, and how far each got. */
  sessions: AiCollaborationSessionOutcome[];
  sessionCounts: AiCollaborationSessionCounts;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The stored session digests are the only citable evidence, and their keys were
// checked against each window's lines when written; the shared loop still
// resolves every key against the database before a claim stands.
/** Judge how a candidate worked with AI from the stored session digests, every claim cited to a session line. */
export async function judgeAiCollaboration({
  runId,
  attempt,
  assessmentId,
  sessions,
  sessionCounts,
  database = db,
}: JudgeAiCollaborationInput): Promise<EvalJudgement> {
  const inputs = await loadAiCollaborationInputs({
    runId,
    attempt,
    assessmentId,
    sessions,
    sessionCounts,
    database,
  });
  if (inputs.digests.length === 0) throw new EvalNoSessionDigestsError();

  return runEvidenceKeyJudge({
    assessmentId,
    schema: aiCollaborationJudgeOutputSchema,
    schemaName: "ai_collaboration_eval",
    promptVersion: AI_COLLABORATION_PROMPT_VERSION,
    evidenceSource: "the sessions",
    buildMessages: (retry) => buildAiCollaborationMessages({ inputs, retry }),
    database,
  });
}
