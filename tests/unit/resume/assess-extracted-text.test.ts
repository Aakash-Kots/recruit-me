import { describe, expect, test } from "vitest";
import { assessExtractedText } from "@/lib/helpers/resume/assess-extracted-text";
import type { ExtractedResumeText } from "@/lib/types/resume";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const CLEAN_RESUME_TEXT = `
Senior Backend Engineer at Northwind Logistics, 2021 to present.
Designed and shipped the routing service that plans delivery windows for
regional carriers, moving scheduling off a nightly batch and onto a queue.
Reduced median dispatch latency and removed the overnight reconciliation job.
Earlier, at Harbour Analytics, built ingestion pipelines for telemetry data
and maintained the reporting warehouse used by the operations team.
`.repeat(2);

function buildExtracted(
  overrides: Partial<ExtractedResumeText> = {},
): ExtractedResumeText {
  return {
    text: CLEAN_RESUME_TEXT,
    pageCount: 2,
    wasTruncated: false,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assessExtractedText", () => {
  test("an ordinary text-based resume is parsed as-is", () => {
    expect(assessExtractedText(buildExtracted()).isUsable).toBe(true);
  });

  // The strongest fallback signal: a scanned page carries an image, not text.
  test("a scanned document's near-empty text layer is rejected", () => {
    const assessment = assessExtractedText(
      buildExtracted({ text: "Résumé\nPage 1\n", pageCount: 3 }),
    );
    expect(assessment.isUsable).toBe(false);
    expect(assessment.diagnostics.charactersPerPage).toBeLessThan(200);
  });

  test("replacement characters from a broken encoding are rejected", () => {
    const assessment = assessExtractedText(
      buildExtracted({ text: "�".repeat(200) + CLEAN_RESUME_TEXT }),
    );
    expect(assessment.isUsable).toBe(false);
    expect(assessment.diagnostics.nonPrintableRatio).toBeGreaterThan(0.02);
  });

  test("vowelless gibberish from broken glyph mapping is rejected", () => {
    const assessment = assessExtractedText(
      buildExtracted({
        text: "Kxrtn Bfghj Mnpqr Wxzcv Tprsn Jkltm Vbnms Qwrtp ".repeat(40),
      }),
    );
    expect(assessment.isUsable).toBe(false);
    expect(assessment.diagnostics.vowellessTokenRatio).toBeGreaterThan(0.15);
  });

  // HTML, SMTP, and SFTP are vowelless words that belong on a real resume, so
  // the vowel test must not fire on an acronym-dense skills section.
  test("a skills list full of acronyms is not mistaken for gibberish", () => {
    const assessment = assessExtractedText(
      buildExtracted({
        text: `${CLEAN_RESUME_TEXT}\nSkills: HTML SMTP SFTP HTTPS GRPC JWT XSLT`,
      }),
    );
    expect(assessment.isUsable).toBe(true);
  });

  test("letter-spaced extraction is rejected", () => {
    const assessment = assessExtractedText(
      buildExtracted({ text: "S e n i o r B a c k e n d E n g i n e e r ".repeat(40) }),
    );
    expect(assessment.isUsable).toBe(false);
    expect(assessment.diagnostics.singleCharacterTokenRatio).toBeGreaterThan(
      0.25,
    );
  });

  // A docx has no pages, so the per-page rule must not veto every Word resume.
  test("a document with no page count is judged on its other signals", () => {
    const assessment = assessExtractedText(buildExtracted({ pageCount: null }));
    expect(assessment.isUsable).toBe(true);
    expect(assessment.diagnostics.charactersPerPage).toBeNull();
  });

  test("empty text scores without dividing by zero", () => {
    const assessment = assessExtractedText(
      buildExtracted({ text: "", pageCount: 0 }),
    );
    expect(assessment.isUsable).toBe(false);
    expect(assessment.diagnostics.nonPrintableRatio).toBe(0);
    expect(assessment.diagnostics.vowellessTokenRatio).toBe(0);
  });

  test("truncation is carried through to the persisted diagnostics", () => {
    expect(
      assessExtractedText(buildExtracted({ wasTruncated: true })).diagnostics
        .wasTruncated,
    ).toBe(true);
  });
});
