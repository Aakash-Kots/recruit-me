import { toCaptureBody } from "@/lib/helpers/capture/to-capture-body";
import type {
  ExternalizedProjectionBodies,
  ProjectedAgentTurnRow,
  ProjectedCodeChangeRow,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExternalizeProjectionBodiesInput = {
  turns: readonly ProjectedAgentTurnRow[];
  codeChanges: readonly ProjectedCodeChangeRow[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A text copied verbatim from an L0 body hashes to that body's own sha, so a
// turn's prompt and an edit's prior file text share the row ingest already wrote.
/** Swap the projector's turn and code change texts for sha256 refs, with the bodies they name. */
export async function externalizeProjectionBodies({
  turns,
  codeChanges,
}: ExternalizeProjectionBodiesInput): Promise<ExternalizedProjectionBodies> {
  const externalTurns = await Promise.all(
    turns.map(async ({ promptText, finalReply, planText, ...turn }) => {
      const [prompt, reply, plan] = await Promise.all([
        toCaptureBody(promptText),
        finalReply === null ? null : toCaptureBody(finalReply),
        planText === null ? null : toCaptureBody(planText),
      ]);
      return {
        row: {
          ...turn,
          promptSha256: prompt.sha256,
          finalReplySha256: reply?.sha256 ?? null,
          planSha256: plan?.sha256 ?? null,
        },
        bodies: [prompt, reply, plan],
      };
    }),
  );
  const externalChanges = await Promise.all(
    codeChanges.map(
      async ({
        patch,
        proposedPatch,
        beforeContent,
        afterContent,
        ...change
      }) => {
        const [stored, proposed, before, after] = await Promise.all([
          toCaptureBody(patch),
          proposedPatch === null ? null : toCaptureBody(proposedPatch),
          beforeContent === null ? null : toCaptureBody(beforeContent),
          afterContent === null ? null : toCaptureBody(afterContent),
        ]);
        return {
          row: {
            ...change,
            patchSha256: stored.sha256,
            proposedPatchSha256: proposed?.sha256 ?? null,
            beforeSha256: before?.sha256 ?? null,
            afterSha256: after?.sha256 ?? null,
          },
          bodies: [stored, proposed, before, after],
        };
      },
    ),
  );
  return {
    turns: externalTurns.map(({ row }) => row),
    codeChanges: externalChanges.map(({ row }) => row),
    bodies: new Map(
      [...externalTurns, ...externalChanges].flatMap(({ bodies }) =>
        bodies.flatMap((body) =>
          body === null ? [] : [[body.sha256, body.content] as const],
        ),
      ),
    ),
  };
}
