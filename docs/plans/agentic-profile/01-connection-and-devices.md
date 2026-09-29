# 01 — Connection and devices

> **Ships in PR 1**, together with [03](03-ingest-and-storage.md) §1, §3 and §4 and all of [05](05-candidate-page.md) ([README → PR plan](README.md#pr-plan)).

## Goal

Give the CLI an identity scoped to the **candidate**, not an assessment, that lasts for as long as the machine stays connected and that the candidate can revoke. After this piece:

- The candidate page ([05](05-candidate-page.md)) mints a 10-minute, single-use **setup token** once the candidate has ticked consent.
- `recruit-me profile connect <setup-token>` ([04](04-cli-profile-commands.md)) exchanges it for a **device token**, stored on the machine at mode 0600.
- Every other `/api/agentic-profile` route authenticates that device token, and a revoked device is refused on its next request.

## Depends on

- **The copy-a-command precedent**, which this mirrors:
  - `POST /api/harness/setup/exchange` (`server/routes/harness.ts:271`);
  - `exchangeHarnessSetupToken` (`src/server/services/harness/exchange-harness-setup-token.ts`);
  - `verifyHarnessSetupToken` (`src/server/services/harness/verify-harness-setup-token.ts`).
- **The HMAC token helper**, `signHmacToken` / `verifyHmacToken` in `src/lib/helpers/common/hmac-token.ts` (`v1.<b64url payload>.<b64url sig>`).
- **Secret derivation**, the pattern of `deriveAssessmentPushSecret` in `src/server/services/workbench/helpers.ts:243`: `HMAC-SHA256(WORKBENCH_DAEMON_SECRET, "<purpose>:<id>")`.
- **Middleware and rate limiting**, the shape of `server/middleware/harness-auth.ts` (`HarnessAuthEnv`, `harnessAuthMiddleware`) and `server/lib/helpers/api/rate-limit-by-assessment.ts`.

## Why not reuse the assessment tokens

The assessment push token is stateless HMAC: nothing server-side can revoke it, and it dies with the assessment's 30-day TTL. That is right for an assessment. It is wrong for something that sits in a candidate's user-level Claude Code settings for months and uploads from every repository they open. The device token is therefore **stateful**: a random secret whose hash is a row the candidate can revoke.

The setup token can stay stateless HMAC because it lives for 10 minutes, and a nonce makes it single-use (below).

---

## 1. Setup token

Minted by a server action on the candidate page, only after the consent checkbox is ticked:

```ts
type AgenticSetupTokenPayload = {
  candidateProfileId: string;
  consentVersion: AgenticCaptureConsentVersion;
  nonce: string;                             // crypto.randomUUID()
  expiresAt: number;                         // now + AGENTIC_SETUP_TOKEN_TTL_MS (10 min)
};
```

- **Secret:** `deriveAgenticSetupSecret(candidateProfileId)` = `HMAC-SHA256(WORKBENCH_DAEMON_SECRET, "agentic-setup:<candidateProfileId>")`, beside the existing derivations. The `agentic-setup:` prefix means no harness, AI-key or sandbox token can ever verify as a setup token. No new env var.
- **Verification** needs the profile id before the signature can be checked. Decode the payload unverified (`decodeUnverifiedHmacPayload`), derive the secret from its `candidateProfileId`, then `verifyHmacToken`. This is the same two-step `verifyHarnessSetupToken` uses.
- **Single use:** the nonce is written to `agentic_capture_device.setup_nonce`, which is unique. A second exchange with the same token hits the unique constraint and is refused, so a token left in shell history or a screenshot mints at most one device.
- **No purpose field.** `hmac-token.ts` is generic over `{ expiresAt }`, and `HarnessTokenPurpose` (`src/lib/enums/harness.ts`) belongs to assessment tokens. The `agentic-setup:` secret prefix is the domain separation.
- **Payload schema:** `agenticSetupTokenPayloadSchema` in `src/lib/schemas.ts`.

## 2. Device token

- `rmp_` followed by 32 random bytes, base64url. The prefix makes it greppable in a leaked log and distinct from the `v1.` HMAC tokens.
- Only `sha256(token)` (hex) is stored, as `token_hash`. The plaintext is returned once, in the exchange response, and never logged.
- It does not expire. It stops working when the candidate revokes it, deletes their account, or runs `recruit-me profile disconnect`.

## 3. Schema

`agentic_capture_device`, in `src/server/db/schema.ts`:

| Column | Type | Notes |
|---|---|---|
| `id` | `text` uuid pk | |
| `candidate_profile_id` | `text` not null | fk `candidate_profile.id`, `ON DELETE CASCADE` |
| `token_hash` | `text` not null unique | sha256 hex of the device token |
| `setup_nonce` | `text` not null unique | the setup token's nonce; enforces single use |
| `consent_version` | `agentic_capture_consent_version` not null | copied from the setup token |
| `hostname` | `text` not null | as reported by the CLI; display only, capped at 255 |
| `platform` | `text` not null | `darwin` / `linux` / `win32`; display only |
| `cli_version` | `text` | updated on each authenticated request when it changes |
| `created_at` | `timestamptz` not null default now | |
| `last_seen_at` | `timestamptz` | throttled; see middleware |
| `revoked_at` | `timestamptz` | null while active |

Index on `(candidate_profile_id)` for the page's device list.

**Enum:** `agenticCaptureConsentVersionEnum = pgEnum("agentic_capture_consent_version", ["v1"])` in `schema.ts`, and `AgenticCaptureConsentVersion { V1 = "v1" }` in a new `src/lib/enums/agentic-profile.ts`, edited together.

## 4. Routes

A new `server/routes/agentic-profile.ts`, mounted with `app.route("/api/agentic-profile", agenticProfileRoutes)` in `server/index.ts`.

| Route | Auth | Body limit | Does |
|---|---|---|---|
| `POST /devices/exchange` | setup token in body | 16 KB | `exchangeAgenticSetupToken({ setupToken, hostname, platform, cliVersion })` → `{ deviceToken, deviceId, candidateEmail }` |
| `GET /me` | device | — | `{ deviceId, candidateEmail, consentVersion }` for `profile status` |
| `DELETE /devices/current` | device | — | revokes the calling device (used by `profile disconnect`) |

The ingest route is in [03](03-ingest-and-storage.md). Request and response schemas go in `src/lib/schemas.ts`, response types in `src/lib/types/agentic-profile.ts`.

The exchange route is unauthenticated apart from the token itself, so it gets its own `RateLimiterMemory` keyed by client IP (10 per minute), like the identity limiter in `server/routes/harness.ts:78`.

## 5. Middleware

`server/middleware/agentic-capture-auth.ts` exports `AgenticCaptureAuthEnv` (`{ agenticDevice: { deviceId, candidateProfileId } }`) and `agenticCaptureAuthMiddleware`:

1. Read `Authorization: Bearer rmp_…`. Anything else is 401.
2. `authenticateAgenticDevice({ token })` in `src/server/services/agentic-profile/authenticate-agentic-device.ts` hashes it and loads the row. A missing or revoked row throws `AgenticDeviceUnauthorizedError`, which maps to 401 `DEVICE_REVOKED`.
3. If `last_seen_at` is older than `AGENTIC_DEVICE_LAST_SEEN_THROTTLE_MS` (5 minutes), update it and `cli_version` without blocking the request on the write. This keeps the device list honest without a write on every hook.

A new `rateLimitByAgenticDevice` in `server/lib/helpers/api/`, built like `rateLimitByAssessment` but keyed by `deviceId`, runs after it. The limit is `AGENTIC_CAPTURE_RATE_LIMIT_PER_MINUTE` = 600, the same budget as a harness assessment. A backfill is paced by the CLI to stay under it.

Error mapping lives in a new `server/lib/helpers/api/to-agentic-capture-error-response.ts`, like `to-harness-error-response.ts`.

## 6. Services

All in `src/server/services/agentic-profile/`, one per file, throwing typed errors from `src/lib/errors/agentic-profile.ts`:

| Service | Used by |
|---|---|
| `mint-agentic-setup-token.ts` | the page's server action ([05](05-candidate-page.md)) |
| `exchange-agentic-setup-token.ts` | `POST /devices/exchange` |
| `authenticate-agentic-device.ts` | the middleware |
| `list-agentic-devices.ts` | the page |
| `revoke-agentic-device.ts` | the page, and `DELETE /devices/current` |

`revokeAgenticDevice({ candidateProfileId, deviceId })` sets `revoked_at` and is idempotent. It checks the device belongs to the profile, since the page passes a device id from the client. Revoking keeps the device's captured data (README open question on retention).

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `agentic_capture_device`, `agentic_capture_consent_version` |
| `src/lib/enums/agentic-profile.ts` | **new**: `AgenticCaptureConsentVersion` |
| `src/lib/constants/agentic-profile.ts` | **new**: TTLs, throttle, rate limit, token prefix |
| `src/lib/schemas.ts`, `src/lib/types/agentic-profile.ts`, `src/lib/errors/agentic-profile.ts` | payload, request and response shapes; errors |
| `src/server/services/workbench/helpers.ts` | `deriveAgenticSetupSecret` beside the other derivations |
| `src/server/services/agentic-profile/*` | the five services above |
| `server/middleware/agentic-capture-auth.ts` | **new** |
| `server/lib/helpers/api/rate-limit-by-agentic-device.ts`, `to-agentic-capture-error-response.ts` | **new** |
| `server/routes/agentic-profile.ts`, `server/index.ts` | **new** route group and mount |

## Verification

1. `bun run check` passes.
2. Vitest (`tests/unit/agentic-profile/`):
   - a setup token verifies under its own secret and fails under a harness push secret for the same id;
   - an expired token is refused;
   - a second exchange with the same token is refused (nonce unique);
   - the stored hash matches `sha256(deviceToken)` and the plaintext is never persisted;
   - a revoked device is refused with `DEVICE_REVOKED`;
   - `revokeAgenticDevice` refuses a device owned by another profile.
3. Manual, in PR 1 with the page from [05](05-candidate-page.md), against a dev stack the user starts:
   - generate a command on the page and exchange its token by hand: `curl -X POST <hono>/api/agentic-profile/devices/exchange` with `{ setupToken, hostname, platform, cliVersion }`. The device appears on reload;
   - exchanging the same token again is refused;
   - `GET /me` with `Authorization: Bearer <deviceToken>` returns the device;
   - revoke the device on the page, and the same `GET /me` returns 401 `DEVICE_REVOKED`.

   PR 3 repeats this through the CLI: `profile connect`, then `profile status` after the revoke.

## Open questions

- Should `hostname` be shown as reported, or should the candidate name the device at connect time? Hostnames like `alexs-mbp` are personal but also the most recognisable label.
