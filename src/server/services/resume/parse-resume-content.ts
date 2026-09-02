import { MODEL_RESUME_PARSE } from "@/lib/constants/models";
import { OPENROUTER_PDF_PLUGINS } from "@/lib/constants/openrouter";
import {
  ContentPartType,
  LlmCallStage,
  MessageRole,
  ReasoningEffort,
} from "@/lib/enums/ai";
import { ResumeExtractionMethod } from "@/lib/enums/resume";
import { buildResumeParsePrompt } from "@/lib/helpers/resume/build-resume-parse-prompt";
import { parsedResumeSchema } from "@/lib/schemas";
import type { CompletionMessage } from "@/lib/types/ai";
import type { ParsedResumeOutcome } from "@/lib/types/resume";
import { createStructuredCompletion } from "@/server/ai/structured-completion";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ParseResumeContentInput = {
  /** The text layer, or null to have the model read the document itself. */
  extractedText: string | null;
  /** Only read on the multimodal path. */
  document: { filename: string; bytes: Uint8Array } | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Build the user turn, attaching the document when there is no usable text. */
function toParseMessages(input: ParseResumeContentInput): CompletionMessage[] {
  const prompt = buildResumeParsePrompt(input.extractedText);
  if (input.extractedText !== null || input.document === null) {
    return [{ role: MessageRole.User, content: prompt }];
  }

  return [
    {
      role: MessageRole.User,
      content: [
        { type: ContentPartType.Text, text: prompt },
        {
          type: ContentPartType.File,
          file: {
            filename: input.document.filename,
            file_data: `data:application/pdf;base64,${Buffer.from(input.document.bytes).toString("base64")}`,
          },
        },
      ],
    },
  ];
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Turn a resume into structured rows. The same multimodal model handles both a
 * clean text layer and a scanned page, so the fallback adds no new integration.
 */
export async function parseResumeContent(
  input: ParseResumeContentInput,
): Promise<ParsedResumeOutcome> {
  const isMultimodal = input.extractedText === null;

  const completion = await createStructuredCompletion({
    model: MODEL_RESUME_PARSE,
    schema: parsedResumeSchema,
    schemaName: "parsed_resume",
    stage: LlmCallStage.ResumeParse,
    reasoningEffort: ReasoningEffort.Medium,
    messages: toParseMessages(input),
    ...(isMultimodal ? { plugins: OPENROUTER_PDF_PLUGINS } : {}),
  });

  return {
    parsed: completion.data,
    extractionMethod: isMultimodal
      ? ResumeExtractionMethod.Multimodal
      : ResumeExtractionMethod.Programmatic,
  };
}
