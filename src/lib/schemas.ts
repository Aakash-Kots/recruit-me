import { z } from "zod/v4";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import { CLAIM_VERDICTS_REQUIRING_CITATION } from "@/lib/constants/verification";
import { ClaimType, ClaimVerdict, ClaimVerifiability } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Auth forms */
// /////////////////////////////////////////////
// These gate the browser only — Better Auth revalidates every field server-side,
// so a bypass costs a worse error message, not a bad row.

/** Credentials the sign-in form submits. */
export const signInSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});
export type SignInInput = z.infer<typeof signInSchema>;

/** Fields the email and password sign-up form submits. */
export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email: z.email("Enter a valid email address"),
  // Mirrors Better Auth's own minPasswordLength/maxPasswordLength defaults, so
  // the browser and the server never disagree about which passwords are valid.
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(128, "Use at most 128 characters"),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

// /////////////////////////////////////////////
/* Resume ingestion */
// /////////////////////////////////////////////

/** Metadata the browser declares to be handed a signed upload URL. */
export const resumeUploadRequestSchema = z.object({
  originalFilename: z.string().trim().min(1, "Choose a file").max(255),
  contentType: z.string().min(1),
  byteSize: z.number().int().positive(),
});
export type ResumeUploadRequest = z.infer<typeof resumeUploadRequestSchema>;

/** Identifies the resume whose bytes have finished uploading. */
export const resumeUploadConfirmationSchema = z.object({
  resumeId: z.string().min(1),
});
export type ResumeUploadConfirmation = z.infer<
  typeof resumeUploadConfirmationSchema
>;

// Nullable, never optional: strict outputs mark every property required, so the
// model emits null and `.optional()` would reject it on every dateless resume.

/** Structured resume content, exactly as the parse model must return it. */
export const parsedResumeSchema = z.object({
  experiences: z.array(
    z.object({
      companyName: z.string(),
      title: z.string(),
      /** "YYYY", "YYYY-MM", or "YYYY-MM-DD"; null when the resume states none. */
      startedOn: z.string().nullable(),
      endedOn: z.string().nullable(),
      isCurrent: z.boolean(),
      description: z.string().nullable(),
    }),
  ),
  skills: z.array(z.object({ name: z.string() })),
  education: z.array(
    z.object({
      institution: z.string(),
      credential: z.string().nullable(),
      fieldOfStudy: z.string().nullable(),
      startedOn: z.string().nullable(),
      endedOn: z.string().nullable(),
    }),
  ),
});
export type ParsedResume = z.infer<typeof parsedResumeSchema>;

// /////////////////////////////////////////////
/* Claim extraction */
// /////////////////////////////////////////////

/**
 * Atomic claims decomposed from one batch of resume experiences. The model
 * emits neither dates nor row ids: both are set from the experience row, which
 * removes the largest hallucination surface this stage would otherwise have.
 */
export const extractedClaimsSchema = z.object({
  claims: z.array(
    z.object({
      /** 1-based position of the experience in the prompt this claim came from. */
      experienceNumber: z.number().int(),
      claimType: z.enum(ClaimType),
      verifiability: z.enum(ClaimVerifiability),
      statement: z.string(),
      subject: z.string(),
      sourceQuote: z.string(),
    }),
  ),
});
export type ExtractedClaims = z.infer<typeof extractedClaimsSchema>;

/**
 * Verifiability labels for a candidate's listed skills. The model only ever
 * classifies here — every string written to the row comes from the skill row,
 * so a bare list cannot become invented prose.
 */
export const classifiedSkillsSchema = z.object({
  skills: z.array(
    z.object({
      name: z.string(),
      claimType: z.enum(ClaimType),
      verifiability: z.enum(ClaimVerifiability),
    }),
  ),
});
export type ClassifiedSkills = z.infer<typeof classifiedSkillsSchema>;

// /////////////////////////////////////////////
/* Claim adjudication */
// /////////////////////////////////////////////

/**
 * One verdict on one claim. The model cites the numbers written on the evidence
 * tags rather than row ids: a number is checkable against a known range, which
 * makes an unresolvable citation impossible rather than merely unlikely.
 */
export const claimAdjudicationSchema = z
  .object({
    verdict: z.enum(ClaimVerdict),
    // Deliberately unbounded here. Numeric minimum and maximum are the JSON
    // Schema keywords providers most often ignore, and a parse failure costs a
    // whole completion, so the range is enforced on read instead.
    /** Evidence strength, not verdict strength. Clamped into 0..1 on read. */
    confidence: z.number(),
    rationale: z.string(),
    /** 1-based numbers off the <repository> tags in the prompt. */
    citedRepositoryNumbers: z.array(z.number().int()),
    /** 1-based numbers off the <commit> tags in the prompt. */
    citedCommitNumbers: z.array(z.number().int()),
  })
  // A refinement rather than a post-call check: the completion helper feeds the
  // failure back as a correction turn. `unsupported` is exempt because it is by
  // definition the verdict reached when there was nothing to cite.
  .refine(
    (adjudication) =>
      !CLAIM_VERDICTS_REQUIRING_CITATION.includes(adjudication.verdict) ||
      adjudication.citedRepositoryNumbers.length +
        adjudication.citedCommitNumbers.length >
        0,
    { error: "a verdict resting on positive evidence must cite it" },
  );
export type ClaimAdjudication = z.infer<typeof claimAdjudicationSchema>;

// /////////////////////////////////////////////
/* Commit clustering */
// /////////////////////////////////////////////

/**
 * Prose describing one repository quarter's work. Only the prose is asked for:
 * the repository, the window, and the commit count are rendered from rows we
 * already hold, so the model cannot misstate them.
 */
export const commitClusterSummarySchema = z.object({
  summary: z.string(),
});
export type CommitClusterSummary = z.infer<typeof commitClusterSummarySchema>;

// /////////////////////////////////////////////
/* Search */
// /////////////////////////////////////////////

/** The raw recruiter query, as the search page hands it to the pipeline. */
export const searchQuerySchema = z.object({
  query: z.string().trim().min(1).max(SEARCH_QUERY_MAX_CHARACTERS),
});
export type SearchQueryInput = z.infer<typeof searchQuerySchema>;

/**
 * Recruiter prose split into the filters that constrain retrieval and the phrase
 * that gets embedded. Arrays are required and possibly empty rather than
 * nullable: an omitted key and an invented filter are the same failure, and an
 * invented filter silently removes matching people with nothing to point at.
 */
export const searchIntentSchema = z.object({
  /** The capability being searched for, embedded and used as the full-text query. */
  semanticQuery: z.string(),
  /** Copied as the recruiter typed them; canonicalised in code, not by the model. */
  languages: z.array(z.string()),
  // Deliberately unbounded. Numeric minimum is among the JSON Schema keywords
  // providers most often ignore, and a parse failure costs a whole completion,
  // so the range is repaired on read instead.
  minYearsExperience: z.number().nullable(),
  locations: z.array(z.string()),
  /** Assertions the recruiter wants checked against evidence, phrased as claims. */
  claimsToVerify: z.array(z.string()),
  /** Preferences that are not constraints, so nothing filters on them. */
  softSignals: z.array(z.string()),
});
export type SearchIntent = z.infer<typeof searchIntentSchema>;

/** Whether the signed-in candidate wants to appear in recruiter search. */
export const searchVisibilitySchema = z.object({
  isSearchable: z.boolean(),
});
export type SearchVisibilityInput = z.infer<typeof searchVisibilitySchema>;

// /////////////////////////////////////////////
/* Inngest event payloads */
// /////////////////////////////////////////////
// One schema per event name in src/lib/constants/inngest-events.ts. These type
// both ends of the wire — inngest.send() and the function handler.

/** Payload for a GitHub ingestion run over one candidate's account. */
export const githubAccountIngestEventSchema = z.object({
  candidateProfileId: z.string(),
});
export type GithubAccountIngestEvent = z.infer<
  typeof githubAccountIngestEventSchema
>;

/** Payload for parsing one uploaded resume document. */
export const resumeParseEventSchema = z.object({
  candidateProfileId: z.string(),
  resumeId: z.string(),
});
export type ResumeParseEvent = z.infer<typeof resumeParseEventSchema>;

/** Payload for decomposing one parsed resume into claims. */
export const claimsExtractEventSchema = z.object({
  candidateProfileId: z.string(),
  resumeId: z.string(),
});
export type ClaimsExtractEvent = z.infer<typeof claimsExtractEventSchema>;

/** Payload for re-adjudicating a candidate's claims against current evidence. */
export const claimsVerifyEventSchema = z.object({
  candidateProfileId: z.string(),
});
export type ClaimsVerifyEvent = z.infer<typeof claimsVerifyEventSchema>;

/** Payload for re-embedding a candidate's chunks after a source row changes. */
export const chunksEmbedEventSchema = z.object({
  candidateProfileId: z.string(),
});
export type ChunksEmbedEvent = z.infer<typeof chunksEmbedEventSchema>;
