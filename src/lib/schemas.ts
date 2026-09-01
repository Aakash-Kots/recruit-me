import { z } from "zod/v4";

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
