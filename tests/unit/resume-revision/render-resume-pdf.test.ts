import { describe, expect, test } from "vitest";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type { ResumeRevisionHeader } from "@/lib/types/resume-revision";
import { renderResumePdf } from "@/server/services/resume-revision/render-resume-pdf";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function draft(overrides: Partial<ResumeRevisionDraft> = {}): ResumeRevisionDraft {
  return {
    summary: "Platform engineer who ships.",
    experiences: [
      {
        sourceExperienceId: "exp-1",
        companyName: "Acme",
        title: "Staff Engineer",
        startedOn: "2021-01",
        endedOn: null,
        isCurrent: true,
        description: "Led the platform team and cut latency 40%.",
      },
    ],
    skills: [{ name: "TypeScript" }, { name: "Postgres" }],
    education: [
      {
        institution: "State University",
        credential: "BSc",
        fieldOfStudy: "Computer Science",
        startedOn: "2013",
        endedOn: "2017",
      },
    ],
    projects: [
      {
        name: "Analytical Engine",
        description: "A mechanical general-purpose computer.",
        url: "github.com/ada/engine",
        startedOn: "1837",
        endedOn: null,
      },
    ],
    certifications: [
      {
        name: "AWS Solutions Architect",
        issuer: "Amazon",
        issuedOn: "2022",
        credentialUrl: null,
      },
    ],
    links: [{ label: "GitHub", url: "github.com/ada" }],
    ...overrides,
  };
}

const header: ResumeRevisionHeader = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  headline: "Platform engineer",
  location: "London",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

// Doubles as the Bun / yoga-wasm compatibility canary for @react-pdf/renderer:
// if this throws under Bun, the whole render path is unusable and needs a fallback.
describe("renderResumePdf", () => {
  test("renders a fixture draft into a non-empty PDF buffer", async () => {
    const bytes = await renderResumePdf({ draft: draft(), header });
    expect(bytes.byteLength).toBeGreaterThan(0);
    // "%PDF" magic number, so we know it is a PDF and not some other buffer.
    expect(Array.from(bytes.subarray(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
  });

  test("renders a draft with empty sections and null header fields", async () => {
    const bytes = await renderResumePdf({
      draft: draft({ skills: [], education: [] }),
      header: { name: "Nemo", email: "nemo@example.com", headline: null, location: null },
    });
    expect(bytes.byteLength).toBeGreaterThan(0);
  });
});
