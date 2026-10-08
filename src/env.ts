import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

// /////////////////////////////////////////////
/* Env */
// /////////////////////////////////////////////

/** Typed, validated environment. Importing this module triggers validation. */
export const env = createEnv({
  server: {
    DATABASE_URL: z.string().url(),
    DATABASE_POOL_URL: z.string().url().optional(),
    REDIS_URL: z.string().url().default("redis://localhost:6379"),
    SUPABASE_URL: z.string().url(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
    SUPABASE_STORAGE_BUCKET: z.string().min(1).default("recruit-me"),
    BETTER_AUTH_SECRET: z.string().min(1),
    BETTER_AUTH_URL: z.string().url(),
    FRONTEND_URL: z.string().url().default("http://localhost:3000"),
    GITHUB_CLIENT_ID: z.string().min(1),
    GITHUB_CLIENT_SECRET: z.string().min(1),
    GITHUB_APP_ID: z.string().min(1),
    GITHUB_APP_SLUG: z.string().min(1),
    GITHUB_APP_CLIENT_ID: z.string().min(1),
    GITHUB_APP_CLIENT_SECRET: z.string().min(1),
    /** The App's PEM private key, base64-encoded so its newlines survive. */
    GITHUB_APP_PRIVATE_KEY: z.string().min(1),
    GITHUB_APP_WEBHOOK_SECRET: z.string().min(1),
    /** smee.io channel used as the App's Webhook URL in development; read only by the local forwarder. */
    GITHUB_APP_WEBHOOK_PROXY_URL: z.string().url().optional(),
    INNGEST_EVENT_KEY: z.string().optional(),
    INNGEST_SIGNING_KEY: z.string().optional(),
    /** Resend API key; unset on a local stack, where emails print to the console. */
    RESEND_API_KEY: z.string().min(1).optional(),
    /** Sender for every email, on a domain verified in Resend. */
    EMAIL_FROM: z.string().min(1).default("Telos <onboarding@resend.dev>"),
    OPENROUTER_API_KEY: z.string().min(1),
    // Optional so the stack boots without it; code evals fail until it is set.
    /** Anthropic API key the eval model proxy calls the Code eval reviewer with. */
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    VOYAGE_API_KEY: z.string().min(1),
    // Optional so the stack boots without it; recording observations fail until it is set.
    /** A paid-tier Gemini API key, used only to watch assessment recordings. */
    GEMINI_API_KEY: z.string().min(1).optional(),
    E2B_API_KEY: z.string().min(1),
    /** The E2B template alias `sandbox-daemon`'s build script publishes. */
    E2B_WORKBENCH_TEMPLATE_ID: z.string().min(1),
    // Optional so the stack boots without it; code evals fail until it is set.
    /** The E2B template alias `reviewer-runner`'s build script publishes. */
    E2B_REVIEWER_TEMPLATE_ID: z.string().min(1).optional(),
    /** Root secret per-sandbox access secrets are derived from; never enters a sandbox. */
    WORKBENCH_DAEMON_SECRET: z.string().min(1),
    /** 32-byte AES-256-GCM key, base64-encoded, that seals stored integration secrets. */
    INTEGRATION_ENCRYPTION_KEY: z.string().min(1),
    // Optional so `bun dev` alone still boots; opening a workbench without it
    // fails loudly, because a sandbox cannot reach a localhost API.
    /** The origin a sandbox reaches the Hono API on, a tunnel URL in development. */
    WORKBENCH_API_PUBLIC_URL: z.string().url().optional(),
    /** Days an assessment's recording footage is kept before the retention sweep deletes it. */
    ASSESSMENT_RECORDING_RETENTION_DAYS: z.coerce
      .number()
      .int()
      .positive()
      .default(180),
  },
  client: {
    NEXT_PUBLIC_API_URL: z.string().url().default("http://localhost:4000"),
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  },
  experimental__runtimeEnv: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
  // Server scripts (Hono, workers) validate eagerly; skip only when explicitly asked.
  skipValidation: process.env.SKIP_ENV_VALIDATION === "1",
  emptyStringAsUndefined: true,
});
