# 05 — Email code verification

## Goal

Open school verification to users who cannot or will not do the Microsoft round trip. A signed-in user picks their school, enters a school-domain address, receives a short code at that mailbox, and enters it back. Success stamps the **same three columns** `01-school-identity.md` stamps — `schoolId`, `schoolEmail`, `schoolVerifiedAt` — so nothing downstream (cards, matchups, leaderboards) knows or cares which path proved the mailbox.

This is a follow-on, not a launch requirement: UIUC students all have the Microsoft path. It matters the day a seeded school is not a Microsoft campus, or a student's personal account is their identity here and they want the school attached to it.

## Depends on

`01-school-identity.md` for the `school` table and the stamp columns — and **an email provider, which the stack does not have.** Every prior series has worked around this absence (`business-platform/README.md` records copied invite links; `01` in this series chose Microsoft OAuth partly *because* it sends nothing). This PR is the first that cannot work around it: sending the code **is** the proof. Picking the provider is a dependency decision the user makes before this PR starts; the design below assumes only "a service that can send one templated email" behind a `sendSchoolVerificationEmail` function in `src/server/`.

---

## The flow

```text
dashboard school card ──► "verify with a school email" ──► enter address
      │
      ▼
domain must match a seeded school ──► else rejected inline, nothing sent
      │
      ▼
service issues code ──► school_email_verification row (code HASHED, 10 min TTL)
      │                        │
      ▼                        ▼
email with 6-digit code   enter code ──► hash-compare, attempt-counted
                                 │
                                 ▼
                     stamp schoolId / schoolEmail / schoolVerifiedAt
                     mark row consumed
```

Design points, each doing one job:

- **Domain-checked before sending.** An address whose domain matches no `school.emailDomain` is rejected without a send — the platform never emails arbitrary addresses, and the error tells the user which schools exist.
- **The code is stored hashed** (same posture as a password: a DB read must not mint verifications), 6 digits, single-use, `ARENA_EMAIL_CODE_TTL_MINUTES = 10`.
- **Attempts are counted on the row**, capped at `ARENA_EMAIL_CODE_MAX_ATTEMPTS = 5`, after which the row is dead and the user starts over. Guessing 6 digits at 5 tries per send is not a strategy.
- **Sends are rate-limited in Redis** per user *and* per target address (`ARENA_EMAIL_CODE_SEND_LIMIT_PER_DAY = 5`) — the second key is what stops using the platform to bombard a classmate's inbox.
- **Success is idempotent with `01`.** The stamping write is the shared service both paths call; a user who verifies by code and later links Microsoft (or vice versa) re-stamps the same columns harmlessly.

### Why not Better Auth's `verification` table

Better Auth owns a generic `verification` table (`identifier`/`value`/`expiresAt`) for its own flows. Reusing it would mean our service writing into a plugin-owned shape with no room for attempt counts or consumption state, and the schema rules already treat plugin tables as theirs. A purpose-built table is smaller than the workaround.

---

## Schema changes

```ts
export const schoolEmailVerification = pgTable(
  "school_email_verification",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    schoolId: text("school_id").notNull().references(() => school.id),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    expiresAt: timestamp("expires_at").notNull(),
    consumedAt: timestamp("consumed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("school_email_verification_profile_idx").on(table.candidateProfileId)],
);
```

Issuing a new code expires the profile's previous pending row (one live code per user). Consumed and expired rows are kept — they are the audit trail for the abuse limits — with retention deferred to whichever operations PR this series eventually grows.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run these autonomously.

---

## Services and UI

```text
src/server/services/schools/issue-school-email-code.ts    domain check, hash, row, send
src/server/services/schools/confirm-school-email-code.ts  compare, count, stamp, consume
src/server/services/schools/stamp-school-verification.ts  the shared write, extracted from 01's verify-school-account
```

Typed errors in `src/lib/errors/schools.ts` (`SchoolDomainNotRecognizedError`, `SchoolCodeExpiredError`, `SchoolCodeInvalidError` carrying remaining attempts, `SchoolCodeSendLimitError`). Constants join `src/lib/constants/arena.ts`. The dashboard school card from `01` grows the second path: an email input → code input two-step inline in the card, driven by two `createAuthenticatedAction` actions. No new routes.

---

## Open questions

- **Which email provider?** The decision this PR is gated on. Whatever is chosen becomes the platform's first outbound-email dependency, and the business-platform series (invitation emails, `09-operations.md`) will immediately want it too — worth choosing once for both.
- **Does code verification unlock less than Microsoft verification?** Both prove mailbox control; Microsoft additionally proves a live institutional account. If graduated-student pollution becomes real, the expiry lever from `01`'s open questions may apply per-path. This series treats them as equal.
- **Plus-addressing and dots.** `netid+arena@illinois.edu` is the same mailbox. Normalizing before uniqueness checks matters the day one mailbox should mean one verified profile — which is itself an open question this series has not needed to answer, since nothing yet enforces one-profile-per-school-email.
