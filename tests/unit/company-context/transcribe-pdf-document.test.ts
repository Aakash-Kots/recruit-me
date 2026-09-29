import { beforeEach, describe, expect, test, vi } from "vitest";
import { COMPANY_DOCUMENT_TRANSCRIPTION_MAX_BYTES } from "@/lib/constants/company-context";
import { OPENROUTER_FREE_PROVIDER_PREFERENCES } from "@/lib/constants/openrouter";
import { LlmCallStage } from "@/lib/enums/ai";
import { CompanyDocumentUnreadableError } from "@/lib/errors/company-context";
import { transcribePdfDocument } from "@/server/services/company-context/transcribe-pdf-document";

const { createStructuredCompletionMock } = vi.hoisted(() => ({
  createStructuredCompletionMock: vi.fn(),
}));

vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion: createStructuredCompletionMock,
}));

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("transcribePdfDocument", () => {
  beforeEach(() => {
    createStructuredCompletionMock.mockReset();
  });

  test("refuses a scan over the transcription cap without calling the model", async () => {
    await expect(
      transcribePdfDocument({
        filename: "huge.pdf",
        bytes: new Uint8Array(COMPANY_DOCUMENT_TRANSCRIPTION_MAX_BYTES + 1),
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentUnreadableError);
    expect(createStructuredCompletionMock).not.toHaveBeenCalled();
  });

  test("returns the model's markdown, billed to the transcription stage on a free endpoint", async () => {
    createStructuredCompletionMock.mockResolvedValue({
      data: { markdown: "# Roadmap" },
    });

    await expect(
      transcribePdfDocument({ filename: "roadmap.pdf", bytes: new Uint8Array(8) }),
    ).resolves.toBe("# Roadmap");
    expect(createStructuredCompletionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: LlmCallStage.CompanyDocumentTranscription,
        provider: OPENROUTER_FREE_PROVIDER_PREFERENCES,
      }),
    );
  });
});
