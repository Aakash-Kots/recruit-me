import { z } from "zod/v4";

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
