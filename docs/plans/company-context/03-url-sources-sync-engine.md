# 03: URL sources and the pull sync engine

**PR:** `feat(company-context): URL sources and the pull sync engine`. Series: [README](README.md).

## Context

PRs 01 and 02 ingest uploads: an action creates a `company_document`, `document.ingest` reads the bytes from storage, and `document.index` chunks and embeds them. Nothing yet *pulls* from somewhere else, so the pull half of the adapter contract (`listChanges` + `fetchDocument`) has no caller.

This PR adds:

- **a `url` source kind.** One page, or a bounded same-origin crawl seeded by `sitemap.xml`. Pages go through Readability + linkedom to article HTML, then through PR 01's normalizer as `SourceDocumentFormat.File`.
- **a reusable SSRF guard** in `src/server/lib/network/`: http(s) only, DNS resolved and checked against private, loopback, link-local and metadata ranges (IPv4 and IPv6), re-checked on every redirect.
- **robots.txt** (RFC 9309) and a fixed user agent.
- **the generic sync engine**: `company-context/source.sync` (one bounded page per run, cursor advanced last, self-continuing) and `company-context/sources.schedule` (cron, `singleton: skip`, fans out due sources).
- **the ingest seam**: `document.ingest` learns to call `adapter.fetchDocument` for pull sources instead of reading storage.
- **UI**: "Add URL" inside `CompanyContextSourcesEditor`, so onboarding and settings both get it, plus per-source status, last error, **Sync now** and **Remove**.

This PR proves the pull contract before any OAuth connector exists. **Linear, Jira, Notion and GitHub must reuse the engine without editing it.** The split:

| Generic: connectors reuse unchanged | URL-specific: connectors replace |
|---|---|
| `source.sync` + `sources.schedule` workflows and their activities | `urlSourceAdapter` (`listChanges`, `fetchDocument`) |
| `syncCompanySourcePage`: list → upsert refs → delete → enqueue ingest → advance cursor | `UrlSourceCursor` and its Zod schema |
| Cursor-version CAS, `nextSyncAt` as schedule *and* lease, send-id scheme | BFS crawl planner, sitemap seeding, the two-pass tombstone rule |
| `CompanySourceStatus` and the failure → status mapping (incl. `reauth_required`) | robots.txt, Readability extraction, link extraction |
| `selectDocumentsToIngest` + `company_document.listedUpdatedAt` | `urlCompanySourceConfigSchema` variant |
| The ingest seam (`readCompanySourceDocument`) | `AddUrlSourceDialog` and `addCompanyUrlSource` |
| `requestCompanySourceSync`, `deleteCompanySource`, the source row shell (status, error, Sync now, Remove) | |
| `fetchPublicUrl` / `assertPublicUrl` (any server-side fetch of a user-supplied URL) | |

## Depends on

- **PR 01** (merged, per the README contract; its doc was not yet written when this was, so names below are the README's):
  - `company_source` (`kind`, `config`, `syncCursor`, `status`, `lastSyncedAt`, `lastSyncError`, `createdByUserId`) and `company_document` (unique `(sourceId, externalId)`, `contentHash`, `version`, `status`, `documentType`, `extractFacts`, `sourceUpdatedAt`, `uri`, `title`, `parsedMarkdown`, `storagePath`) in `src/server/db/schema.ts`.
  - `CompanySourceKind`, `CompanyDocumentStatus`, `CompanyDocumentType` in `src/lib/enums/company-context.ts`; `companySourceConfigSchema` (discriminated union on `kind`) in `src/lib/schemas.ts`.
  - The adapter contract, `COMPANY_SOURCE_ADAPTERS` and the push adapter in `src/server/services/company-context/sources/`.
  - `normalize-document.ts` (turndown for HTML, unpdf for PDF, passthrough for MD/TXT).
  - `company-context/document.ingest` and its activities in `workers/activities/company-context/`, incl. `to-inngest-error.ts`.
  - PR 01's document-deletion service (storage + cascade; PR 04 later adds stale marking).
  - `CompanyContextSourcesEditor` in `src/shared-components/company-context/`, rendered by the settings tab and the onboarding step.
- **PR 02:** `document.index` runs after ingest, so a synced page becomes searchable with no further wiring.
- **Existing code:**
  - Inngest client + event record: `workers/workflows/inngest-client.ts:51` (`InngestEvents`), registration array `workers/workflows/functions.ts:33`.
  - Two-entry concurrency (per-key + cap): `workers/workflows/resume/parse-document.ts:28`, `workers/workflows/github/process-webhook-delivery.ts:33`.
  - Send ids keyed on the triggering `event.id`: `workers/workflows/resume/parse-document.ts:73`. `step.sendEvent` fan-out: `workers/workflows/assessment-evals/run-evals.ts:38`.
  - Cron functions: `workers/workflows/workbench/pause-idle-sandboxes.ts`, `workers/workflows/assessment-recordings/purge-expired.ts` (neither uses `singleton`; the SDK's `singleton.key` is optional in inngest 3.54.2).
  - `RetryAfterError` translation: `workers/activities/github/to-inngest-error.ts:20`.
  - Services that `inngest.send` with a stable id: `src/server/services/resume/start-resume-parse.ts:45`.
  - Actions: `createAuthenticatedAction` (`src/server/action-helpers.ts:36`), `assertOrganizationRole` (`src/server/services/organizations/assert-organization-role.ts`), `ORGANIZATION_MANAGER_ROLES` (`src/lib/constants/organizations.ts:45`), org actions file `src/app/org/[orgSlug]/actions.ts`.
  - `useOptimisticAction`: `src/hooks/use-optimistic-action.ts:37`.
  - Webhook substrate (design only, §10): `WebhookIngressConfig` / `WebhookDeliveryFacts` (`server/lib/types/webhooks.ts:29`, `:10`), `logWebhookDelivery` (`server/lib/helpers/webhooks/log-delivery.ts:36`), the GitHub route (`server/routes/github-webhooks.ts:22`, `:78`), `webhook_provider` pgEnum (`src/server/db/schema.ts:524`), `markWebhookDeliveryStatus` (`src/server/services/webhooks/mark-delivery-status.ts:27`).
  - Test fakes: `createRecordingDatabase` (`tests/unit/_recording-database.ts:119`); `vi.mock("@/server/inngest")` precedent in `tests/unit/assessments/start-assessment.test.ts:52`.
- **Pattern:** doc 12's Gmail sync, `docs/plans/business-platform/12-mailbox-sync-and-correspondence.md` at `7c1b2bb`: bounded page per run, self re-send, cursor advanced last, concurrency keyed on the thing whose cursor it guards, fetch and write in one activity so payloads never become step output.

## 0. Checks (confirm while building)

| # | Question | If not |
|---|---|---|
| V1 | Does Bun 1.3's `node:https.request` honour a custom `lookup`, so the socket can be pinned to the address we validated (TLS still verifies the hostname)? | Keep Bun `fetch` with validate-then-connect. The residual DNS-rebinding window (TTL-0 record flips between our lookup and fetch's) is written down in `fetch-public-url.ts` and in Out of scope. **Answered 2026-09-28, Bun 1.3.14: partly.** `node:https.request` does call a custom `lookup`, but only with `{ all: true }` and an array result, which Bun doesn't document keeping. We kept `fetch` with validate-then-connect; the window is written down in `fetch-public-url.ts`. |
| V2 | Does Bun `fetch(url, { redirect: "manual" })` return the real 3xx with a readable `Location`, not an opaque redirect? | Expected yes. If not, the guard can't re-check hops, so it refuses redirects outright (the seed must be the final URL) and the dialog says so. **Answered 2026-09-28: yes.** `redirect: "manual"` returns the real 3xx with a readable `Location`, so every hop is re-checked. |
| V3 | Does a linkedom `document` expose `baseURI` / `documentURI` for Readability's relative-link fix-up? | Absolutize every `a[href]` and `img[src]` against the final URL before `new Readability(...)`. Do this regardless; it's cheap. **Done regardless:** `href` and `src` are absolutized against the final URL before Readability runs. |
| V4 | Inngest allows at most two concurrency constraints. How many does PR 01's `document.ingest` already use? | If two, replace the global cap with the per-source key (§8). A per-org cap is less important than per-host politeness. **Answered 2026-09-28: two** (per-org 2, global 10). The per-org key was replaced by `event.data.sourceId` (2), and the global cap stays. Uploads keep a per-org limit, since an org has one upload source. |
| V5 | Does `net.BlockList` work in Bun? | **Answered 2026-09-28, Bun 1.3.14: yes.** `check()` matches IPv4 and IPv6 subnets, and matches `::ffff:10.0.0.1` against an IPv4 `10.0.0.0/8` rule. The guard still unwraps mapped addresses itself, so it doesn't lean on that. |

## 1. Schema (user runs `db:generate` + `db:migrate`)

In `src/server/db/schema.ts`:

```ts
export const companySourceKindEnum = pgEnum("company_source_kind", ["upload", "url"]);

export const companySourceStatusEnum = pgEnum("company_source_status", [
  "idle",
  "syncing",
  "error",
  "reauth_required",
]);
```

If PR 01 shipped `company_source_status` with different values, this PR renames them to these (`ALTER TYPE ... RENAME VALUE`, not drop/add; the generated migration must be checked for that).

On `companySource`:

```ts
/** When the schedule next picks this source up; null for push sources and while reauth is required. Doubles as the in-flight lease. */
nextSyncAt: timestamp("next_sync_at"),
/** Bumped on every cursor write; a continuation carries the version it expects, so a superseded chain no-ops. */
syncCursorVersion: integer("sync_cursor_version").notNull().default(0),
```

- Index: `index("company_source_next_sync_at_idx").on(table.nextSyncAt)`, for the schedule's due scan.
- The README lists `nextSyncAt` among `company_source`'s columns. If PR 01 already added it, only the index and `syncCursorVersion` are new here.
- `syncCursorVersion` is not in the README's column list. It is what makes two chains for one source merge instead of double-crawling (§7). It's generic.

On `companyDocument`:

```ts
/** The sourceUpdatedAt the last listing reported; a different value on the next listing means re-ingest. */
listedUpdatedAt: timestamp("listed_updated_at"),
```

**Why a second timestamp.** `sourceUpdatedAt` is the *content's* age; PR 04's supersede logic reads it (a 2021 blog post is older than a 2026 handbook). The listing's timestamp is a *change signal*. For Linear or Notion they're the same value. For a URL they aren't: the page's `article:modified_time` is known only after fetching, and a listing's signal is "when we first saw this fingerprint". Comparing a change signal to a content age would re-ingest every page on every pass. Upload documents leave it null.

## 2. Enums, constants, errors

**`src/lib/enums/company-context.ts`** (PR 01's file):

```ts
/** Mirrors the `company_source_status` pgEnum. */
export enum CompanySourceStatus {
  /** Nothing in flight; the schedule picks it up at nextSyncAt. Push sources stay here. */
  Idle = "idle",
  /** A sync was requested or a page chain is running; nextSyncAt is the lease. */
  Syncing = "syncing",
  /** The last run failed; lastSyncError says why and nextSyncAt is the retry. */
  Error = "error",
  /** A connector's credential was rejected; the schedule skips it until the connection is repaired. */
  ReauthRequired = "reauth_required",
}

// TS-only: stored in company_source.config, never a column.
/** Whether a URL source reads one page or crawls the site under it. */
export enum UrlSourceMode {
  Page = "page",
  Crawl = "crawl",
}

// TS-only: a property of one run, never of a row.
/** How one sync page ended. */
export enum CompanySourceSyncPageOutcome {
  Continued = "continued",
  Completed = "completed",
  /** The cursor moved since this event was sent; another chain owns the source. */
  Superseded = "superseded",
  /** A permanent failure was recorded on the source. */
  Failed = "failed",
  ReauthRequired = "reauth_required",
  /** The source was deleted, or is a push source. */
  NotSyncable = "not_syncable",
}
```

`CompanySourceKind` gains `Url = "url"`, the same change as the pgEnum.

**`reauth_required` for connectors.** No URL path reaches it. It exists now so the status mapping is written once:
- A connector's `getAccessToken()`, or its API client on a 401, throws `CompanySourceReauthRequiredError`.
- The engine records `status = reauth_required`, `lastSyncError`, `nextSyncAt = null`, so the schedule skips it.
- The UI shows **Reconnect**. That's disabled in this PR since no kind can reach it.
- Repairing the connection (integrations work) sets `status = idle`, `nextSyncAt = now()`.

**`src/lib/constants/company-context.ts`** (PR 01's file):

| Constant | Value | Why |
|---|---|---|
| `COMPANY_SOURCE_RESYNC_INTERVAL_MS: Record<CompanySourceKind, number \| null>` | `upload: null`, `url: 24h` | A `Record`, so a new kind can't compile until it picks a cadence. `null` means push. |
| `COMPANY_SOURCE_SYNC_LEASE_MS` | 30 min | A chain that dies becomes due again after this. |
| `COMPANY_SOURCE_SYNC_ERROR_RETRY_MS` | 6 h | `nextSyncAt` after a failed run. |
| `COMPANY_SOURCE_SCHEDULE_CRON` | `"*/15 * * * *"` | |
| `COMPANY_SOURCE_SCHEDULE_BATCH_SIZE` | 100 | Sources claimed per tick. |
| `COMPANY_SOURCE_SYNC_RETRIES` | 3 | |
| `COMPANY_SOURCE_SYNC_ORG_CONCURRENCY` | 2 | Pages in flight per org. |
| `COMPANY_SOURCE_MAX_CHANGES_PER_PAGE` | 100 | Engine guard on an adapter's page (upserts + deletions). |
| `COMPANY_DOCUMENT_INGEST_SOURCE_CONCURRENCY` | 2 | Per-source ingest parallelism, i.e. per-host politeness (§8). |
| `COMPANY_URL_SOURCES_MAX_PER_ORG` | 20 | |
| `URL_SOURCE_DEFAULT_MAX_DEPTH` / `URL_SOURCE_MAX_DEPTH_CAP` | 2 / 3 | |
| `URL_SOURCE_DEFAULT_MAX_PAGES` / `URL_SOURCE_MAX_PAGES_CAP` | 50 / 200 | Also bounds cursor size (§6). |
| `URL_SOURCE_FETCHES_PER_PAGE` | 10 | URLs fetched per `listChanges` call. |
| `URL_SOURCE_FETCH_DELAY_MS` / `URL_SOURCE_MAX_CRAWL_DELAY_MS` | 1 000 / 10 000 | Gap between fetches; robots `Crawl-delay` is honoured up to the cap. |
| `URL_SOURCE_MAX_URL_LENGTH` | 1 024 | Longer discovered links are dropped. |
| `URL_SOURCE_MAX_SITEMAP_FETCHES` | 3 | Sitemap index children followed per pass. |
| `URL_SOURCE_MIN_TEXT_CHARS` | 200 | Below this a crawled page isn't a document. |
| `URL_SOURCE_PASS_MAX_AGE_MS` | 6 h | A pass older than this is abandoned and restarted. |
| `URL_SOURCE_TRACKING_PARAMS` | `utm_*`, `gclid`, `fbclid`, `mc_cid`, `mc_eid`, `_hsenc`, `_hsmi` | Stripped by normalization. |
| `URL_SOURCE_SKIPPED_EXTENSIONS` | images, video, audio, archives, fonts, `.css`, `.js` | Not enqueued. |
| `COMPANY_CONTEXT_FETCH_USER_AGENT` | `"RecruitMeContextBot/1.0"` | Sent on every fetch. Its product token, `RecruitMeContextBot`, is what robots groups match. Add a `(+url)` contact once a public bot page exists. |

**`src/lib/constants/public-fetch.ts`** (new):
- `PUBLIC_FETCH_BLOCKED_IPV4_CIDRS` / `PUBLIC_FETCH_BLOCKED_IPV6_CIDRS` (the §4 table).
- `PUBLIC_FETCH_ALLOWED_PORTS = [80, 443]`.
- `PUBLIC_FETCH_BLOCKED_HOSTNAME_SUFFIXES = ["localhost", ".localhost", ".local", ".internal", ".home.arpa"]`. Defence in depth; DNS is still checked.
- `PUBLIC_FETCH_DEFAULT_TIMEOUT_MS = 15_000`, `PUBLIC_FETCH_DEFAULT_MAX_BYTES = 5 MiB`, `PUBLIC_FETCH_MAX_REDIRECTS = 5`.
- `ROBOTS_TXT_MAX_BYTES = 500 KiB` (RFC 9309's parse floor).

**Errors.** `src/lib/errors/public-fetch.ts` (new), all extending `AppError`:

| Error | When |
|---|---|
| `PublicUrlBlockedError` | Bad scheme, credentials in the URL, disallowed port, a blocked hostname, or any resolved address that isn't public. The message names no address. |
| `PublicFetchRedirectLimitError` | More than `maxRedirects` hops. |
| `PublicFetchTooLargeError` | `Content-Length` or the streamed byte count passes `maxBytes`. |
| `PublicFetchContentTypeError` | Response content type not in the caller's allowlist. |
| `PublicFetchTimeoutError` | The abort signal fired. |
| `PublicFetchHttpError` | Non-2xx/304 final status; carries `status` and parsed `retryAt` for 429/503. |

`src/lib/errors/company-context.ts` (PR 01's file) adds:

| Error | When |
|---|---|
| `CompanySourceNotFoundError` | No source with that id in the org. |
| `CompanySourceLimitReachedError` | `COMPANY_URL_SOURCES_MAX_PER_ORG`. |
| `CompanySourceAlreadyExistsError` | Same normalized URL and mode already a source in this org. |
| `CompanySourceNotSyncableError` | Sync now on a push source. |
| `CompanySourceReauthRequiredError` | Generic; thrown by connector adapters (above). |
| `CompanySourceUnavailableError` | The source as a whole can't be read this run: robots.txt unreachable (RFC 9309: assume complete disallow), seed DNS failure. |
| `CompanySourceRateLimitedError` | Carries `retryAt`. 429/503 with `Retry-After`, or a connector's rate limit. |
| `UrlSourceDisallowedByRobotsError` | robots.txt disallows the seed. |
| `UrlSourceUnreadableError` | `fetchDocument` found no readable text; the message says the page may need JavaScript. |
| `CompanySourceChangePageInvalidError` | An adapter returned more than `COMPANY_SOURCE_MAX_CHANGES_PER_PAGE` changes. That's an adapter bug. |

**`workers/activities/company-context/to-inngest-error.ts`** (PR 01's):
- `CompanySourceRateLimitedError` → `RetryAfterError(message, retryAt)`, as `workers/activities/github/to-inngest-error.ts:20` does.
- Non-retriable: `CompanySourceNotFoundError`, `CompanySourceChangePageInvalidError`, `UrlSourceUnreadableError`, `PublicUrlBlockedError`, `PublicFetchTooLargeError`, `PublicFetchContentTypeError`, `PublicFetchRedirectLimitError`.
- Everything else (timeouts, `PublicFetchHttpError` 5xx, `CompanySourceUnavailableError`) stays retriable.

## 3. Schemas and types

**`src/lib/schemas.ts`**, a new variant in `companySourceConfigSchema`:

```ts
/** A URL source: one page, or a bounded same-origin crawl under it. */
export const urlCompanySourceConfigSchema = z.object({
  kind: z.literal(CompanySourceKind.Url),
  /** Normalized on create; the crawl's seed and origin. */
  url: z.url({ protocol: /^https?$/ }).max(URL_SOURCE_MAX_URL_LENGTH),
  mode: z.enum(UrlSourceMode),
  maxDepth: z.number().int().min(0).max(URL_SOURCE_MAX_DEPTH_CAP),
  maxPages: z.number().int().min(1).max(URL_SOURCE_MAX_PAGES_CAP),
  /** Only crawl paths under this prefix, e.g. "/blog/"; null crawls the whole origin. */
  includePathPrefix: z.string().startsWith("/").max(512).nullable(),
  /** What every document from this source is filed as, e.g. EngineeringStandards for an eng handbook. */
  documentType: z.enum(CompanyDocumentType),
});
```

- Page mode is stored as `maxDepth: 0, maxPages: 1`. The crawler then needs no page-mode branch (§6).
- The action input, `createUrlCompanySourceSchema`, is `organizationIdSchema` (`src/lib/schemas.ts:939`) extended with `url`, `mode`, optional `maxDepth` / `maxPages` / `includePathPrefix`, and `documentType`. The service fills defaults. `companySourceIdSchema` is `{ organizationId, sourceId }`.
- **The cursor schema**, `urlSourceCursorSchema`, mirrors `UrlSourceCursor` below. The adapter parses `input.cursor` with it. A cursor that fails to parse (a shape change) is treated as null: a fresh pass with nothing known, which re-lists every page and deletes nothing that pass.
- **The event**:

```ts
/** Payload for one bounded page of a company source sync. */
export const companySourceSyncEventSchema = z.object({
  sourceId: z.string(),
  // Read by the per-org concurrency key, which can only see event data.
  organizationId: z.string(),
  /** The cursor version this run continues from; null for a kick (create, schedule, Sync now, webhook). */
  expectedCursorVersion: z.number().int().nullable(),
});
export type CompanySourceSyncEvent = z.infer<typeof companySourceSyncEventSchema>;
```

PR 01's ingest event schema gains `sourceId` (§8).

**`src/lib/types/company-context.ts`**:

```ts
/** A URL source's crawl state, persisted in company_source.sync_cursor; never a step output. */
export type UrlSourceCursor = {
  version: 1;
  /** Null between passes. */
  pass: UrlCrawlPass | null;
  /** Pages the last completed pass kept, keyed by externalId, with their change validators. */
  known: Record<string, UrlPageValidators>;
  /** externalIds missing from the last completed pass; deleted if they are missing again. */
  missingOnce: string[];
};

/** One full crawl in progress. */
export type UrlCrawlPass = {
  startedAt: string;
  /** The seed's origin after redirects. */
  origin: string;
  robots: RobotsPolicy;
  /** The BFS queue. */
  frontier: UrlFrontierEntry[];
  /** Normalized URLs queued or fetched this pass, so nothing is enqueued twice. */
  visited: string[];
  /** Pages that answered this pass, with fresh validators. */
  observed: Record<string, UrlPageValidators>;
  /** externalIds that failed transiently this pass; kept, never tombstoned. */
  retained: string[];
};

/** A queued URL and how deep it was found. */
export type UrlFrontierEntry = { url: string; depth: number };

/** What decides whether a page changed without re-ingesting it. */
export type UrlPageValidators = {
  etag: string | null;
  lastModified: string | null;
  /** sha256 of the extracted text, so a changed CSRF token isn't a changed page. */
  fingerprint: string;
  /** When this fingerprint was first seen; the listing's sourceUpdatedAt. */
  changedAt: string;
};

/** A parsed robots.txt, reduced to the group that applies to our user agent. */
export type RobotsPolicy = {
  rules: RobotsRule[];
  crawlDelayMs: number | null;
  sitemaps: string[];
};
```

Plus `RobotsRule`, `FetchPublicUrlInput` and `PublicFetchResponse` in `src/lib/types/public-fetch.ts` (§4), and `SyncCompanySourcePageResult`.

## 4. SSRF guard (`src/server/lib/network/`)

This is a generic helper with no company-context imports, so anything that fetches a user-supplied URL later can reuse it. It lives under `src/server/` because it imports `node:dns` and `node:net`.

**`is-public-ip-address.ts`**: `isPublicIpAddress(address: string): boolean`.
- A module-level `net.BlockList` built from the constants.
- IPv6 addresses with an embedded IPv4 (`::ffff:0:0/96` mapped, `64:ff9b::/96` NAT64, `2002::/16` 6to4) are unwrapped and the IPv4 is checked too. Mapped addresses are unwrapped explicitly, not left to BlockList (V5).
- Anything `net.isIP` rejects is not public.

| Range | Why |
|---|---|
| `0.0.0.0/8`, `127.0.0.0/8`, `::/128`, `::1/128` | this host, loopback |
| `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7` | private, ULA (incl. AWS IMDS `fd00:ec2::254`) |
| `169.254.0.0/16`, `fe80::/10`, `fec0::/10` | link-local (incl. `169.254.169.254`, the cloud metadata address) |
| `100.64.0.0/10` | CGNAT (incl. Alibaba metadata `100.100.100.200`) |
| `192.0.0.0/24`, `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32` | protocol assignments, documentation |
| `198.18.0.0/15`, `192.88.99.0/24` | benchmarking, 6to4 relay |
| `224.0.0.0/4`, `ff00::/8`, `240.0.0.0/4`, `255.255.255.255/32` | multicast, reserved, broadcast |
| `100::/64`, `2001::/23` | discard, IETF (incl. Teredo) |

**`assert-public-url.ts`**: `assertPublicUrl(url: URL): Promise<void>`. Throws `PublicUrlBlockedError` unless:
- the protocol is `http:` or `https:`;
- there's no `username` / `password`;
- the port is empty or in `PUBLIC_FETCH_ALLOWED_PORTS`;
- the hostname doesn't match a blocked suffix;
- an IP-literal host is public. The WHATWG parser has already turned `2130706433`, `0x7f.1` and `127.1` into `127.0.0.1`, and the tests pin that;
- `dns.promises.lookup(hostname, { all: true, verbatim: true })` returns at least one address and **every** address is public. One private record in a mixed answer blocks the URL. `ENOTFOUND` becomes a `PublicUrlBlockedError` with a "could not be resolved" message; other DNS errors rethrow as retriable.

**`fetch-public-url.ts`**: `fetchPublicUrl(input: FetchPublicUrlInput): Promise<PublicFetchResponse>`.

```ts
type FetchPublicUrlInput = {
  url: URL;
  headers?: Record<string, string>;      // conditional-GET headers; the user agent is always set
  acceptContentTypes: readonly string[]; // e.g. text/html, application/pdf
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
};
type PublicFetchResponse = {
  status: number;                        // 2xx or 304
  finalUrl: URL;
  headers: Headers;
  contentType: string | null;            // lower-cased media type, no parameters
  charset: string | null;
  body: Uint8Array | null;               // null on 304
};
```

The loop:
1. `assertPublicUrl(current)`.
2. `fetch(current, { redirect: "manual", headers: { "user-agent": COMPANY_CONTEXT_FETCH_USER_AGENT, ...headers }, signal: AbortSignal.timeout(timeoutMs) })`. One signal covers the whole chain, so redirects can't stretch the budget.
3. For a 3xx with `Location`: resolve it against `current`, count the hop, go back to step 1. Every hop is re-checked, which is the point (V2). Over the limit throws `PublicFetchRedirectLimitError`.
4. A 304 returns with `body: null`. Any other non-2xx throws `PublicFetchHttpError`, with `retryAt` parsed from `Retry-After` on 429/503.
5. Check the content type against `acceptContentTypes`, then `Content-Length` against `maxBytes`.
6. Stream the body, counting bytes, and cancel the reader past `maxBytes`. Bun decompresses transparently, so the count is decoded bytes and a gzip bomb stops at the cap.

**Rebinding.** With plain `fetch`, the runtime resolves the hostname again after step 1. The file's header comment states the window. V1 decides whether to close it with a pinned `lookup`. An egress proxy is the production-grade answer; see Out of scope.

## 5. Pure helpers (`src/lib/helpers/company-context/`)

**`normalize-source-url.ts`**: `normalizeSourceUrl(raw: string | URL): string | null`. It returns null for non-http(s) URLs, URLs with credentials, and URLs longer than `URL_SOURCE_MAX_URL_LENGTH`. Otherwise it:
- lower-cases the host (the parser already does scheme, punycode and default port);
- drops the fragment;
- strips `URL_SOURCE_TRACKING_PARAMS` and sorts the remaining query params;
- turns an empty path into `/`.

Path case and trailing slashes are kept, because servers treat them differently. **The result is the `externalId`**, after the page's `<link rel="canonical">` is applied, same-origin only (§6).

**`parse-robots-txt.ts`**: `parseRobotsTxt({ body, userAgentToken }): RobotsPolicy` and `isAllowedByRobots({ policy, path }): boolean`, per RFC 9309.
- Groups are matched on the product token, case-insensitive. The most specific matching group wins; otherwise `*`; otherwise allow all.
- `Allow` / `Disallow` support `*` and a trailing `$`. The longest match wins, and `Allow` wins a tie.
- `Sitemap:` lines are collected globally. `Crawl-delay` is read from the chosen group.
- Unknown lines are ignored. Parsing stops at `ROBOTS_TXT_MAX_BYTES`.
- **Fetch policy** (the adapter applies it):
  - 2xx: parse;
  - 4xx: allow all;
  - 5xx or network error: `CompanySourceUnavailableError`, since the RFC says assume complete disallow;
  - redirects: followed by `fetchPublicUrl`.

**`plan-url-crawl.ts`**: the bounding logic, pure so it can be tested without a network.
- `enqueueCrawlLinks({ pass, config, from, links }): UrlCrawlPass`. It adds normalized links at `from.depth + 1` when:
  - `depth + 1 <= maxDepth`;
  - the link is same-origin with `pass.origin`;
  - its path starts with `includePathPrefix`;
  - the extension isn't skipped;
  - robots allows it;
  - it isn't in `visited`;
  - `visited.length < maxPages`.

  It returns a new pass object; nothing is mutated.
- `settleUrlCrawlPass({ cursor, pass }): { deletions: string[]; cursor: UrlSourceCursor }`. It applies **the two-pass tombstone rule**:
  - `missingNow = keys(known) − keys(observed) − retained`;
  - `deletions = missingNow ∩ missingOnce`;
  - the next `missingOnce = missingNow − deletions`;
  - the next `known = observed ∪ (known restricted to retained ∪ next missingOnce)`, with `pass: null`.

**Why two passes.** One bad pass would otherwise wipe a site's context: a maintenance page served with 200, a nav rebuilt with JavaScript, a robots.txt briefly disallowing everything. Requiring a page to be missing from two consecutive full passes costs one day of deletion lag. It needs no UI and no ratio threshold to tune.

## 6. URL adapter (`src/server/services/company-context/sources/url/`)

**`url-source-adapter.ts`** exports `urlSourceAdapter: CompanySourceAdapter = { mode: SourceSyncMode.Pull, listChanges: listUrlSourceChanges, fetchDocument: fetchUrlSourceDocument }`. It's registered in PR 01's `COMPANY_SOURCE_ADAPTERS` as `[CompanySourceKind.Url]: urlSourceAdapter`.

### Where the frontier lives: the cursor

The frontier lives **in the cursor**, not recomputed. A crawl discovers URLs by fetching pages. Recomputing the frontier would mean re-fetching every page already visited on every run, which is quadratic politeness damage.

The cursor never crosses a step boundary: the page activity reads it and writes it (§7). So the 4 MiB cap bounds only the step's counts, and the cursor's size is bounded by the config: `maxPages ≤ 200` URLs of at most 1 024 chars, plus a small validator record each. That's under 1 MB in the worst case and a few KB normally, in a TOASTed jsonb column.

### `listUrlSourceChanges({ source, cursor })`

1. **Parse** `config` with `urlCompanySourceConfigSchema` and `cursor` with `urlSourceCursorSchema` (null on failure).
2. **Start a pass** when `cursor.pass` is null or older than `URL_SOURCE_PASS_MAX_AGE_MS`:
   - Fetch `/robots.txt` for the seed's origin (policy in §5). A seed that robots disallows throws `UrlSourceDisallowedByRobotsError`.
   - **Crawl mode only** (`maxDepth > 0`): collect sitemap URLs from robots `Sitemap:` lines, else `/sitemap.xml`. Follow a `sitemapindex` up to `URL_SOURCE_MAX_SITEMAP_FETCHES` children. Parse `<loc>` / `<lastmod>` with linkedom's XML parser. Filter the same way as `enqueueCrawlLinks`. Sort by path depth, then `lastmod` descending, and take up to `maxPages − 1`. A missing or broken sitemap is silently skipped.
   - `frontier = [seed@0, ...sitemapUrls@1]`, `visited` = the same set, and `origin` = the seed's origin (redirects adopt the final origin at the seed's first fetch).
   - Nothing is persisted until the engine advances the cursor. So a throw here leaves the previous state, and the next kick starts the pass again cleanly.
3. **Fetch** up to `URL_SOURCE_FETCHES_PER_PAGE` entries off the front of the frontier, one at a time, sleeping `max(URL_SOURCE_FETCH_DELAY_MS, min(robots crawlDelayMs, URL_SOURCE_MAX_CRAWL_DELAY_MS))` between fetches. For each entry:
   - **Conditional GET only where links aren't needed:** in page mode, or at `depth == maxDepth`. There, send `If-None-Match` / `If-Modified-Since` from `known[url]`. A 304 carries no body, so an interior page must always be fetched in full to re-discover its links. Otherwise a page reachable only through an unchanged page would vanish from the pass and be tombstoned.
   - `fetchPublicUrl` accepts `text/html`, `application/xhtml+xml`, `text/plain`, `text/markdown` and `application/pdf`. A linked PDF goes through PR 01's unpdf path unchanged.
   - **304**: mark observed with the previous validators, and emit a ref with `sourceUpdatedAt = known.changedAt`. The engine skips ingest.
   - **2xx HTML**:
     - parse with linkedom and read `<link rel=canonical>`; if it's same-origin, it becomes the externalId;
     - extract links from the full DOM (`a[href]`, not `rel~=nofollow`, resolved against `<base href>` or the final URL) and `enqueueCrawlLinks`;
     - run the extraction helper (below) and fingerprint the text;
     - if the fingerprint equals `known[externalId].fingerprint`, keep its `changedAt`; otherwise `changedAt = now`;
     - emit a ref `{ externalId, sourceUpdatedAt: changedAt, title, uri: finalUrl }`.

     Pages under `URL_SOURCE_MIN_TEXT_CHARS` are observed but not emitted, **except the seed**. The seed is always emitted, so an unreadable (JS-rendered) seed surfaces as a failed document with an explanation instead of an empty source.
   - **2xx non-HTML**: fingerprint the bytes and emit.
   - **A redirect off-origin, `PublicUrlBlockedError`, 404/410, robots-disallowed**: not observed. Tombstoned after two passes if known.
   - **5xx, timeout**: added to `retained`, never tombstoned.
   - **429/503 with `Retry-After`**: throw `CompanySourceRateLimitedError`. The step retries after the delay from the unchanged cursor, and refetching the page's first few URLs is harmless.
4. **Return.** If the frontier still has entries: `{ upserts, deletions: [], nextCursor: { ...cursor, pass }, hasMore: true }`. Otherwise `settleUrlCrawlPass` gives `{ upserts, deletions, nextCursor, hasMore: false }`.

A 200-page crawl is 20 chained runs. A daily re-crawl of an unchanged site costs one GET per page (fewer at the leaves, with 304s) and **zero ingests**.

### `fetchUrlSourceDocument({ source, externalId })`

1. `fetchPublicUrl(new URL(externalId))`, unconditional, with the same content types. robots.txt was checked by the listing minutes earlier and isn't re-fetched per document.
2. **HTML:**
   - decode using the header charset, else `<meta charset>`, else UTF-8;
   - linkedom `parseHTML`, absolutizing `href` / `src` (V3);
   - `new Readability(document).parse()`;
   - if it returns null or text under `URL_SOURCE_MIN_TEXT_CHARS`, fall back to `<main>` or `<body>` with `script, style, noscript, svg, nav, header, footer, aside, form` removed, since landing and About pages are often not "readerable";
   - still under the floor: throw `UrlSourceUnreadableError`, which PR 01's ingest records on the document.
   - Result: `{ format: File, bytes: utf8("<article><h1>{title}</h1>{content}</article>"), mimeType: "text/html" }`.
3. **PDF / text / markdown:** the bytes as-is, with their mime type.
4. **Meta:**
   - `title`: Readability title, then `og:title`, then `<title>`, then the URL path;
   - `uri: externalId`;
   - `sourceUpdatedAt`: `article:modified_time`, then `article:published_time`, then `Last-Modified`, then now. This is the content age PR 04 supersedes on;
   - `documentType: config.documentType`;
   - `extractFacts: true`.

The Readability + linkedom extraction is shared by listing (for the fingerprint) and fetch. It lives in the service folder's `helpers.ts` (the one sanctioned grab-bag), as `extractReadableHtml({ html, finalUrl })`.

**Changed pages are fetched twice**, once to list and once to ingest. The contract keeps listing and fetching separate so connectors can list cheaply. Avoiding the second GET would mean staging bodies in storage between steps, which isn't worth it at these page counts.

## 7. The generic engine (`src/server/services/company-context/sync/`)

All services take `database?: DbOrTransaction`, throw typed errors, and have no `server-only`.

**`sync-company-source-page.ts`**: `syncCompanySourcePage({ sourceId, expectedCursorVersion, syncEventId }): Promise<SyncCompanySourcePageResult>`. This is the whole engine, one bounded page:

1. **Load** the source. If it's missing, or its adapter is `Push`, return `NotSyncable`. If `status === ReauthRequired`, return `ReauthRequired` without calling the adapter.
2. **Supersede check.** If `expectedCursorVersion !== null` and it differs from `source.syncCursorVersion`, return `Superseded`. Another chain moved the cursor.
3. **List.** `adapter.listChanges({ source, cursor: source.syncCursor })`. **Recordable failures** are caught and written by `recordCompanySourceFailure`, and the call returns `Failed` or `ReauthRequired`. They are `CompanySourceReauthRequiredError`, `UrlSourceDisallowedByRobotsError`, and `PublicUrlBlockedError` on the seed. Everything else propagates, and Inngest retries it.
4. **Validate.** Over `COMPANY_SOURCE_MAX_CHANGES_PER_PAGE` changes throws `CompanySourceChangePageInvalidError`. Upserts are deduped on `externalId`, and a deletion that's also an upsert is dropped.
5. **Upsert refs.** In one transaction:
   - select the existing documents for the page's externalIds;
   - run `selectDocumentsToIngest({ refs, existing })`, a pure helper in `src/lib/helpers/company-context/select-documents-to-ingest.ts`. It picks refs that are new, whose `sourceUpdatedAt` differs from `listedUpdatedAt`, or whose document is `Failed`;
   - insert new rows. `documentType` and `extractFacts` are placeholders until ingest writes the fetched meta. Nothing downstream reads a document before ingest persists it;
   - update `title`, `uri` and `listedUpdatedAt` on changed rows, and reset their status to PR 01's initial status, all with `onConflictDoUpdate` on `(sourceId, externalId)`.
6. **Delete** by `(sourceId, externalId)` through PR 01's document-deletion service, which owns the cascade.
7. **Enqueue ingest.** `inngest.send` one event per selected document, with `id: company-document-ingest-${documentId}-${syncEventId}`. A retried step re-sends the same ids, and Inngest drops them.
8. **Advance the cursor, last.** `advanceCompanySourceCursor` is the **single writer** of `syncCursor`:
   - `UPDATE company_source SET sync_cursor = next, sync_cursor_version = from + 1, …` with `WHERE id = ? AND sync_cursor_version = from`;
   - when `hasMore`: also `status = syncing`, `nextSyncAt = now + LEASE`, which renews the lease;
   - otherwise: also `status = idle`, `lastSyncedAt = now`, `lastSyncError = null`, `nextSyncAt = now + COMPANY_SOURCE_RESYNC_INTERVAL_MS[kind]`;
   - zero rows updated returns `Superseded`.
9. **Return** `{ outcome: Continued | Completed, cursorVersion: from + 1, upserted, enqueued, deleted }`. Counts only.

**Why this order.** A crash before step 8 re-reads the same page next time: the upserts are idempotent, deletions are idempotent, and the ingest sends dedupe. A crash after step 8 has already enqueued everything the page promised. Advancing the cursor before step 7 would silently lose documents for incremental connectors, whose listings never re-report an unchanged item. This is doc 12's rule: *at-least-once plus a unique index.* Listing, writing and advancing are one activity, so neither the page's refs nor the cursor ever becomes step output.

**Why a cursor version.** Every run reads the cursor from the row, not from the event. Without the version, a Sync now clicked mid-crawl would start a second chain that walks alternate pages alongside the first. Whichever chain finished first would reset the pass, and the other would start a whole new crawl. With the version:
- the kick takes the next page;
- the old chain's continuation, which expected the previous version, no-ops as `Superseded`;
- continuation send ids derive from the version, so two chains that reach the same version collapse into one event.

**Other services:**
- **`record-company-source-failure.ts`**, `recordCompanySourceFailure({ sourceId, error })`. The only error → status mapping:
  - `CompanySourceReauthRequiredError` → `reauth_required`, `nextSyncAt = null`;
  - anything else → `error`, `nextSyncAt = now + COMPANY_SOURCE_SYNC_ERROR_RETRY_MS`.

  It writes `lastSyncError` (the error's message, which is written for people) and doesn't touch the cursor.
- **`fail-company-source-sync.ts`**, `failCompanySourceSync({ sourceId, message })`, for `onFailure`. It sets `error`, `lastSyncError` and the retry time, **guarded on `status = syncing`**, so a late failure can't overwrite a run that completed.
- **`claim-due-company-sources.ts`**, `claimDueCompanySources({ limit, now })`. In one transaction:
  - select `id, organizationId` where `nextSyncAt <= now AND status <> 'reauth_required'`, ordered by `nextSyncAt`, `limit`, `FOR UPDATE SKIP LOCKED`;
  - update them to `status = syncing`, `nextSyncAt = now + LEASE`;
  - return `{ sourceId, organizationId, leaseUntilMs }[]`.

  Push sources never have a `nextSyncAt`, so no kind filter is needed. A `syncing` source whose lease expired is due again, which is how a chain the platform lost gets resumed.
- **`request-company-source-sync.ts`**, `requestCompanySourceSync({ organizationId, sourceId, actorUserId })`:
  - asserts a manager role;
  - throws `CompanySourceNotSyncableError` for a push source, and `CompanySourceReauthRequiredError` when reauth is required;
  - is a no-op if `syncing` with an unexpired lease;
  - otherwise sets `syncing` + lease and sends `{ id: company-source-sync-${sourceId}-lease-${leaseUntilMs}, expectedCursorVersion: null }`.
- **`delete-company-source.ts`**, `deleteCompanySource({ organizationId, sourceId, actorUserId })`:
  - asserts a manager role;
  - deletes the source's documents through PR 01's service (storage objects for push documents, then cascade), then deletes the source row.

  An in-flight sync finds no source and returns `NotSyncable`. An in-flight ingest finds no document and no-ops, which is PR 01's behaviour.
- **`create-url-company-source.ts`** (URL-specific), `createUrlCompanySource({ organizationId, actorUserId, input })`:
  - asserts a manager role;
  - normalizes the URL, then runs `assertPublicUrl`, so a private address fails in the dialog and not a minute later;
  - enforces `COMPANY_URL_SOURCES_MAX_PER_ORG` and `CompanySourceAlreadyExistsError`;
  - fills the mode defaults and inserts with `status = syncing`, `nextSyncAt = now + LEASE`, version 0;
  - sends `{ id: company-source-sync-${sourceId}-created, expectedCursorVersion: null }`.

**Send ids, in one place:**

| Sender | Id |
|---|---|
| Create | `company-source-sync-${sourceId}-created` |
| Sync now, schedule | `company-source-sync-${sourceId}-lease-${leaseUntilMs}` |
| Continuation | `company-source-sync-${sourceId}-v${cursorVersion}` |
| Ingest | `company-document-ingest-${documentId}-${syncEventId}` |

## 8. The ingest seam (a change to PR 01's `document.ingest`)

This is the one place that knows push from pull, and it knows it only through `adapter.mode`.

**`src/server/services/company-context/sources/read-company-source-document.ts`**, `readCompanySourceDocument({ document, source }): Promise<FetchedSourceDocument>`:

```ts
const adapter = COMPANY_SOURCE_ADAPTERS[source.kind];
switch (adapter.mode) {
  case SourceSyncMode.Push:  // PR 01's storage read, wrapped as the File format
    return readUploadedCompanyDocument({ document });
  case SourceSyncMode.Pull:
    return adapter.fetchDocument({ source, externalId: document.externalId });
}
```

Changes to PR 01's workflow and activities:
- **The first step** (PR 01's extract/read) calls `readCompanySourceDocument` instead of reading storage directly. Normalize, hash-check and persist are unchanged: `File` goes through `normalizeCompanyDocument`, `Markdown` passes through.
- **Bytes never cross a step boundary.** The fetch and whatever consumes the bytes stay in one activity. If PR 01's first step returns extracted text, it still does; only its input source changed.
- **Persist also writes the fetched meta:** `title`, `uri`, `sourceUpdatedAt`, `documentType`, `extractFacts`. For uploads this is what PR 01 already writes. For pull documents it replaces the engine's placeholders.
- **The event gains `sourceId`,** and the function gains `concurrency: { key: "event.data.sourceId", limit: COMPANY_DOCUMENT_INGEST_SOURCE_CONCURRENCY }`. Without it, a 200-page crawl's listing enqueues up to 100 ingests, and they'd hit the site all at once. The same key protects Notion's and Linear's rate limits later (V4).
- **Failures:** `UrlSourceUnreadableError`, `PublicFetchHttpError` 404/410 and `PublicUrlBlockedError` fail *the document*, not the source, through PR 01's failure path. The document row shows the message. The next pass either re-lists it (then it's retried, since `Failed` always re-ingests) or tombstones it.
- **The hash skip stays in ingest.** The engine can't see content, so it over-sends (every URL ref whose fingerprint moved), and an unchanged normalized hash stops there. That's cheap: no version bump, no re-index.

## 9. Workflows, activities, registration

**`src/lib/constants/inngest-events.ts`:**

```ts
/** Fired to run one bounded page of a company source sync; re-sent by itself until the source is caught up. */
export const INNGEST_EVENT_COMPANY_SOURCE_SYNC = "company-context/source.sync";
```

Register `{ data: CompanySourceSyncEvent }` in `InngestEvents` (`workers/workflows/inngest-client.ts:51`).

**`workers/workflows/company-context/sync-source.ts`:**

```ts
// Keyed by source: that is what guards the cursor. The org key stops one
// workspace's twenty crawls from starving everyone else's.
/** Sync one bounded page of a company source, then continue from its new cursor. */
export const syncCompanySourceFunction = inngest.createFunction(
  {
    id: "company-context-sync-source",
    retries: COMPANY_SOURCE_SYNC_RETRIES,
    concurrency: [
      { key: "event.data.sourceId", limit: 1 },
      { key: "event.data.organizationId", limit: COMPANY_SOURCE_SYNC_ORG_CONCURRENCY },
    ],
    onFailure: async ({ event, step }) => {
      const { sourceId } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeFailCompanySourceSyncActivity({ sourceId, message: event.data.error.message }),
      );
    },
  },
  { event: INNGEST_EVENT_COMPANY_SOURCE_SYNC },
  async ({ event, step }) => {
    const { sourceId, organizationId, expectedCursorVersion } = event.data;

    const page = await step.run("sync-page", () =>
      executeSyncCompanySourcePageActivity({ sourceId, expectedCursorVersion, syncEventId: event.id }),
    );
    if (page.outcome !== CompanySourceSyncPageOutcome.Continued) return page;

    // A fresh event, not a loop: each page is its own run, so run state never accumulates.
    await step.sendEvent("continue", {
      id: `company-source-sync-${sourceId}-v${page.cursorVersion}`,
      name: INNGEST_EVENT_COMPANY_SOURCE_SYNC,
      data: { sourceId, organizationId, expectedCursorVersion: page.cursorVersion },
    });
    return page;
  },
);
```

- If `continue` fails after the cursor advanced, the chain stops mid-pass. The lease expires, and the schedule's claim re-kicks it from the stored cursor.
- `syncEventId: event.id` follows `parse-document.ts:73`.

**`workers/workflows/company-context/schedule-sources.ts`:**

```ts
/** Claim the pull sources that are due and start a sync for each. */
export const scheduleCompanySourcesFunction = inngest.createFunction(
  { id: "company-context-schedule-sources", retries: 1, singleton: { mode: "skip" } },
  { cron: COMPANY_SOURCE_SCHEDULE_CRON },
  async ({ step }) => {
    const due = await step.run("claim-due", () =>
      executeClaimDueCompanySourcesActivity({ limit: COMPANY_SOURCE_SCHEDULE_BATCH_SIZE }),
    );
    if (due.length === 0) return { sent: 0 };
    await step.sendEvent("fan-out", due.map((source) => ({
      id: `company-source-sync-${source.sourceId}-lease-${source.leaseUntilMs}`,
      name: INNGEST_EVENT_COMPANY_SOURCE_SYNC,
      data: { sourceId: source.sourceId, organizationId: source.organizationId, expectedCursorVersion: null },
    })));
    return { sent: due.length };
  },
);
```

- `singleton` protects the tick. The `sourceId` concurrency key protects the cursor (doc 12's distinction).
- The claim step returns at most 100 small tuples.
- The claim happens before the send. If the send fails, the lease expires and the next tick claims the sources again.

**Activities** (`workers/activities/company-context/`), each a thin `try { return await service(...) } catch (error) { throw toInngestError(error) }`:
- `sync-company-source-page.ts`
- `claim-due-company-sources.ts`
- `fail-company-source-sync.ts`

**Registration:** both functions go in `functions` (`workers/workflows/functions.ts:33`), one import each.

## 10. Webhook-driven sources later (design only, no code in this PR)

A connector with webhooks changes **when** `source.sync` fires, nothing else. That's doc 12's Pub/Sub argument. For Linear:

1. `webhook_provider` gains `linear` (pgEnum at `src/server/db/schema.ts:524` + `WebhookProvider` in `src/lib/enums/webhooks.ts`).
2. `server/routes/linear-webhooks.ts` declares a `LINEAR_INGRESS_CONFIG: WebhookIngressConfig`: provider, signature header and prefix, secret, and `extractDeliveryFacts`. It calls `logWebhookDelivery` exactly as `server/routes/github-webhooks.ts:44` does.
   - `WebhookDeliveryFacts` (`server/lib/types/webhooks.ts:10`) is GitHub-shaped today (`installationId`, `repositoryGithubId`). A connector fills those with null.
   - The connector's routing key (Linear organization id) is read from the payload by the processor, not stored on the delivery row.
3. The route sends a small `company-context/webhook.process` event, id'd on the provider delivery id. Its function:
   - resolves the `company_source` rows bound to that provider workspace (through the connection);
   - sends one `source.sync` kick per source with `expectedCursorVersion: null`, reusing the `-lease-` id form after setting the lease;
   - marks the delivery `processed` or `ignored` through `markWebhookDeliveryStatus`.

   This mirrors `github/webhook.process`.
4. A kick runs `listChanges` from the stored incremental cursor, so the webhook needs no payload-level diffing. Push-to-sync latency becomes seconds, and the schedule stays as the backstop.

Nothing in §7–§9 changes for this. That's the test of the design.

## 11. Actions (`src/app/org/[orgSlug]/actions.ts`)

All use `createAuthenticatedAction` with `refreshRouter: true`. The services assert the manager role.

| Action | Schema | Service |
|---|---|---|
| `addCompanyUrlSource` | `createUrlCompanySourceSchema` | `createUrlCompanySource` |
| `syncCompanySourceNow` | `companySourceIdSchema` | `requestCompanySourceSync` |
| `removeCompanySource` | `companySourceIdSchema` | `deleteCompanySource` |

## 12. UI (inside `CompanyContextSourcesEditor`)

Everything goes in `src/shared-components/company-context/`, so the onboarding step and the settings tab get it with no edits to either page.

- **`add-url-source-dialog.tsx`**, `AddUrlSourceDialog`, opened by an **Add URL** button beside the dropzone. In onboarding the copy is "Paste your website or engineering blog". Fields:
  - URL (`Input`, type url);
  - scope (`RadioGroup`): **Just this page** / **This page and linked pages on the same site**;
  - for a crawl: **Up to** (`Select`: 10, 25, 50, 100, 200 pages) and **Only pages under this path** (`Switch`, sets `includePathPrefix` to the URL's path);
  - **What is it?** (`Select`: Website → `Page`, Engineering blog → `Blog`, Handbook → `Handbook`, Engineering docs → `EngineeringStandards`).

  Depth isn't exposed; it defaults to `URL_SOURCE_DEFAULT_MAX_DEPTH`. The dialog closes on submit. **Create is optimistic:** a temp-id row appears as Syncing, and a refusal (private address, duplicate, limit) rolls back and toasts the typed error's message.
- **`company-source-row.tsx`**, `CompanySourceRow`. The generic row shell, which connectors reuse:
  - a kind icon (Phosphor `Globe` for URL);
  - the label, `hostname + path` for URL;
  - a scope badge (`Page`, or `Site · up to 50 pages`);
  - the document count;
  - a status pill from `COMPANY_SOURCE_STATUS_LABELS: Record<CompanySourceStatus, string>`: Syncing (spinner), "Synced 3h ago", Error, Reconnect needed;
  - `lastSyncError` in `text-destructive` when present;
  - actions: **Sync now** (`ArrowsClockwise`) and **Remove** (`Trash`, `AlertDialog` confirm), both `cursor-pointer`. Expanding the row lists the source's documents with PR 01's document list, filtered by `sourceId`, so per-page failures ("No readable text; the page may need JavaScript") show there.
- **Sync now:** `useOptimisticAction` flips the pill to Syncing and clears the error at once. **The sync itself is not optimistic.** Documents appear as the refreshed props arrive. The button stays live, and a second click while syncing is a server no-op.
- **Remove:** optimistic removal of the row; rollback and toast on refusal.
- **Status refresh:** the editor already refreshes while any document is in a non-terminal status (PR 01's mechanism). Any source in `syncing` joins that condition.
- **Loader:** PR 01's editor loader adds `status`, `lastSyncedAt`, `lastSyncError`, `nextSyncAt`, the URL config summary and a per-source document count.
- The upload source shows no Sync now or Remove. The row gets those only when `COMPANY_SOURCE_RESYNC_INTERVAL_MS[kind] !== null`, which is the same predicate the engine uses.

## 13. Dependencies

`bun add @mozilla/readability linkedom`. No IP library: `node:net` `BlockList` covers it (V5).

## Tests

**`tests/unit/network/`:**
- **`is-public-ip-address.test.ts`**, a table of addresses:
  - blocked: `127.0.0.1`, `10.1.2.3`, `172.31.255.255`, `192.168.0.1`, `169.254.169.254`, `100.100.100.200`, `0.0.0.0`, `224.0.0.1`, `::1`, `fe80::1`, `fd00:ec2::254`, `::ffff:127.0.0.1`, `::ffff:a9fe:a9fe`, `64:ff9b::a9fe:a9fe`, `2002:7f00:1::`;
  - allowed: `8.8.8.8`, `1.1.1.1`, `2606:4700:4700::1111`, `172.32.0.1`;
  - rejected: garbage strings.
- **`assert-public-url.test.ts`**, with `node:dns` mocked:
  - `ftp:`, `file:`, `javascript:` → blocked;
  - `https://user:pw@host` → blocked;
  - port 8080 → blocked;
  - `http://2130706433/`, `http://0x7f.1/`, `http://127.1/`, `http://[::ffff:127.0.0.1]/` → blocked (the parser normalizes them);
  - `localhost`, `foo.internal` → blocked without a lookup;
  - a hostname resolving to `[93.184.216.34, 10.0.0.5]` → blocked;
  - `ENOTFOUND` → blocked with the unresolvable message.
- **`fetch-public-url.test.ts`**, with `fetch` and DNS mocked:
  - a public first hop that 302s to `http://169.254.169.254/latest/meta-data` → blocked, and the second request is never sent;
  - a relative `Location` resolves against the current URL;
  - six hops → `PublicFetchRedirectLimitError`;
  - a disallowed content type → rejected;
  - a stream past `maxBytes` → `PublicFetchTooLargeError` and the reader cancelled;
  - 304 → `body: null`;
  - 429 with `Retry-After` → `retryAt` set;
  - the user agent is always sent.

**`tests/unit/company-context/`:**
- **`normalize-source-url.test.ts`**: fragment dropped, tracking params stripped, remaining params sorted, host lower-cased, default port dropped, empty path → `/`, path case and trailing slash kept, credentials / non-http / over-length → null.
- **`parse-robots-txt.test.ts`**: our token's group beats `*`; longest match wins; `Allow` wins ties; `*` and `$` patterns; `Sitemap:` collected across groups; `Crawl-delay` read; no matching group → allow all; empty file → allow all.
- **`plan-url-crawl.test.ts`**:
  - enqueueing: cross-origin, off-prefix, skipped extensions, robots-disallowed and already-visited links are dropped; nothing enqueued past `maxDepth`, or once `visited` reaches `maxPages`; the input pass is not mutated;
  - settling: a page missing once lands in `missingOnce` and isn't deleted; missing twice → deleted; a missing-once page that reappears is cleared; `retained` pages are never tombstoned; a pass with nothing observed deletes nothing that wasn't already missing once.
- **`list-url-source-changes.test.ts`**, with `fetchPublicUrl` mocked:
  - page mode emits one ref and fetches no sitemap;
  - crawl mode seeds from the sitemap and stops at `maxPages`;
  - a same fingerprint keeps `changedAt` (no re-ingest signal);
  - leaves send conditional headers and interior pages don't;
  - a 5xx lands in `retained`;
  - robots 5xx → `CompanySourceUnavailableError`, and a seed disallowed by robots → `UrlSourceDisallowedByRobotsError`;
  - an unreadable seed is still emitted.
- **`select-documents-to-ingest.test.ts`**: new → ingest; equal `listedUpdatedAt` → skip; different → ingest; `Failed` → ingest.
- **`sync-company-source-page.test.ts`**, with `createRecordingDatabase`, a fake pull adapter and `vi.mock("@/server/inngest")`:
  - **cursor-last ordering:** the recorded queries are select docs → upsert docs → delete docs, then `inngest.send`, then **the `company_source` update last**;
  - the update's `WHERE` includes the expected version;
  - an adapter throw → no document writes and no cursor write;
  - an `inngest.send` throw → no cursor write;
  - an expected-version mismatch → `Superseded` and the adapter isn't called;
  - `ReauthRequired` status → the adapter isn't called;
  - `CompanySourceReauthRequiredError` from the adapter → the status update sets `reauth_required` and `nextSyncAt: null`, and the cursor is untouched;
  - `hasMore: false` → `idle`, `lastSyncedAt`, and `nextSyncAt` from the interval;
  - `hasMore: true` → the lease is renewed;
  - deletions reach the deletion service;
  - an over-size page → `CompanySourceChangePageInvalidError`.
- **`company-source-adapters.test.ts`**:
  - every `CompanySourceKind` value has an adapter (the `Record` already forces it at compile time; the test catches a stray cast);
  - `url` is `Pull` and `upload` is `Push`;
  - `COMPANY_SOURCE_RESYNC_INTERVAL_MS[kind]` is null exactly for push adapters.

Inngest orchestration isn't unit-tested (as in C4). The manual run covers it.

## Out of scope

- **OAuth connections and connectors** (Linear, Jira, Notion, GitHub repo docs), and `company_source.connectionId`.
- **Webhooks.** §10 is design only.
- **JS-rendered pages. This is a known limitation.** There's no headless browser, so single-page apps and client-rendered docs sites yield little or no text. The seed then shows as a failed document ("No readable text; the page may need JavaScript"), and crawled pages below the text floor are skipped. A rendering fetcher, e.g. a Browserless- or E2B-backed one behind the same `fetchUrlSourceDocument`, is a later adapter change.
- **Closing the DNS-rebinding window** beyond what V1 allows, and an egress proxy (e.g. smokescreen) for production fetches.
- **Authenticated pages**: basic auth, cookies, private Notion or Confluence exports.
- **A stalled-document sweep.** URL sources self-heal, because every pass re-lists every page and `Failed` documents always re-ingest. An incremental connector never re-lists an unchanged item, so the first one adds a sweep to `sources.schedule` for documents stuck in a non-terminal status.
- **Per-document delete for pull sources.** A deleted page would return on the next pass; remove the source, or narrow `includePathPrefix`, instead.
- **Editing a URL source's config.** Remove and re-add.

## What the user runs

1. `bun install` (new `@mozilla/readability`, `linkedom`).
2. `bun run db:generate`, then `bun run db:migrate`. Check that the migration adds `url` to `company_source_kind`, the status values (a `RENAME VALUE` if PR 01's differ), `next_sync_at` + its index, `sync_cursor_version` and `company_document.listed_updated_at`.
3. `bun run all`. The Inngest dev server should list `company-context-sync-source` and `company-context-schedule-sources`.

## Verification

- `bun run check`.
- **Page mode.** In onboarding, Add URL → a public About page, "Just this page".
  - The row shows Syncing, then "Synced just now" with one document.
  - The document goes through PR 01/02's statuses to indexed.
  - The copilot's `search_company_context` finds a sentence from it with a `K:` citation whose uri is the page.
- **Crawl.** In settings, Add URL → an engineering blog, "This page and linked pages", up to 25, "Only pages under this path".
  - In the Inngest dashboard: a chain of `company-context-sync-source` runs, each `sync-page → continue`, and ≤ 25 documents, all under the prefix.
  - No run's state is above a few KB.
- **Idempotent re-sync.** Sync now again: the pill flips to Syncing immediately. The runs list pages but enqueue **zero** ingests, and no document's `version` moves.
- **Change.** Point a source at a page you control and edit it. Sync now → exactly one ingest, and `version` bumps.
- **Tombstones.** Remove a page from a crawled site you control. After one pass it's still there (`missingOnce`). After a second pass it's deleted, and so are its chunks.
- **Schedule.** Set a source's `next_sync_at` in the past. Within 15 min, `company-context-schedule-sources` claims it (status `syncing`, a lease 30 min out) and a sync runs.
- **Lost chain.** Cancel a mid-crawl run in the Inngest dashboard. After the lease expires, the schedule re-kicks it and the crawl continues from the stored cursor, not from the seed.
- **Superseded.** Click Sync now during a crawl. One chain continues, and the other's next run returns `superseded`.
- **SSRF.** Add URL with `http://169.254.169.254/`, `http://localhost:4000/`, `http://127.1/` and a public URL that 302s to `http://10.0.0.1/`. The first three are refused in the dialog. The redirect becomes a failed page or source with the blocked message, and no request reaches the private address (check the local Hono log for `:4000`).
- **robots.** A site whose robots.txt disallows `RecruitMeContextBot` for the seed: the source shows Error with the robots message.
- **JS-rendered.** A client-rendered SPA URL: one failed document with the "may need JavaScript" message.
- **Remove.** The row disappears at once. Its documents and chunks are gone, and an in-flight sync ends `not_syncable`.
- Record the V1–V4 answers in §0. (Done.)
