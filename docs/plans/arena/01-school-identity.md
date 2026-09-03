# 01 — School identity

## Goal

Let a student prove they belong to a university. After this PR a user can sign up with (or link) a Microsoft account, and when that account's email matches a seeded school domain — `illinois.edu` at launch — their candidate profile carries `schoolId`, `schoolEmail`, and `schoolVerifiedAt`. The profile also gains the `isArenaVisible` opt-in boolean that every later PR gates on.

Nothing about GitHub ingestion, search, or the recruiter product changes.

## Depends on

Nothing in this series.

---

## Why Microsoft, and how the round trip proves the school

UIUC runs student email on Microsoft 365, so every student can complete an Entra ID OAuth flow against the `common` tenant with their `netid@illinois.edu` account. The round trip proves mailbox control the way a verification email would — without the platform sending anything, which matters because no email provider exists in the stack.

The provider config is one block in `src/server/auth-config.ts`, beside the existing GitHub entry:

```ts
socialProviders: {
  github: { ... },
  // Tenant "common" accepts any school's Entra tenant; the domain check —
  // the part that actually verifies a school — is ours, in the account hook.
  microsoft: {
    clientId: env.MICROSOFT_CLIENT_ID,
    clientSecret: env.MICROSOFT_CLIENT_SECRET,
    tenantId: "common",
    prompt: "select_account",
  },
},
```

**Verify the option names against the pinned `better-auth@1.4.22` provider source before wiring** — the Microsoft provider's config shape (notably `tenantId` and `prompt`) has drifted across 1.x.

`src/env.ts` gains `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET` under `server`, and `.env.example` documents both plus the Azure app-registration redirect URI (`{BETTER_AUTH_URL}/api/auth/callback/microsoft`).

`AuthProviderId` in `src/lib/enums/auth.ts` gains `Microsoft = "microsoft"`. As with GitHub, the enum mirrors what Better Auth writes to `account.provider_id`; there is no `pgEnum` because the plugin owns the column.

---

## Two paths to the same stamp

A user reaches verification two ways, and both funnel through the same hook point `src/server/auth-hooks.ts` already uses for GitHub:

1. **Sign up with Microsoft.** A new user whose `user.email` *is* the school address. The existing user-create hook provisions the candidate profile as it does for everyone; the account-create hook then verifies the school.
2. **Link Microsoft to an existing account.** A user who signed up with email/password or GitHub links Microsoft from the dashboard. Only the account-create hook fires. `accountLinking.allowDifferentEmails` is already `true`, so a `gmail.com` signup can link an `illinois.edu` Microsoft account.

In the link path the school email is **not** on the `user` row — it must come from the linked account. Better Auth stores the provider's ID token on `account.idToken`; the verification service decodes its payload and reads `email`, falling back to `preferred_username` (Entra UPNs at UIUC are the mailbox address). The token's signature was already verified by Better Auth during the code exchange; the service only parses claims, it does not re-verify.

### The verification service

```ts
// src/server/services/schools/verify-school-account.ts
export async function verifySchoolAccount(
  input: VerifySchoolAccountInput, // { userId }
): Promise<SchoolVerificationResult>
```

Reads the user's `microsoft` account row, extracts the email claim, lowercases the domain, and looks it up in `school.emailDomain`. On a match it stamps `schoolId`, `schoolEmail`, and `schoolVerifiedAt` on the candidate profile. No match — a personal `outlook.com` account, a different university — is a **no-op that reports why** (`SchoolVerificationOutcome.DomainNotRecognized`), never an error: linking a personal Microsoft account is allowed, it just verifies nothing.

The hook wiring follows the GitHub precedent exactly — a branch on `AuthProviderId.Microsoft` in the account `create.after` and `update.after` hooks, wrapped so it never throws (the hooks file documents why: Better Auth commits first and does not catch). Re-verification on account update is what picks up a student whose school row was seeded after they first linked.

`SchoolVerificationOutcome` (`verified`, `domain_not_recognized`, `no_microsoft_account`) is a TS enum in `src/lib/enums/schools.ts` — service vocabulary, not a DB column, so no `pgEnum`.

---

## Schema changes

```ts
export const school = pgTable("school", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  emailDomain: text("email_domain").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
```

`candidate_profile` gains four columns, all nullable or defaulted so existing rows migrate untouched:

```ts
schoolId: text("school_id").references(() => school.id),
schoolEmail: text("school_email"),
schoolVerifiedAt: timestamp("school_verified_at"),
isArenaVisible: boolean("is_arena_visible").notNull().default(false),
```

No `onDelete` cascade from `school`: school rows are never deleted (see the series README). Row types `School` and the widened `CandidateProfile` go in `src/server/db/types.ts`.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run these autonomously.

### Seeding UIUC

`scripts/db/seed-schools.ts` upserts (on `emailDomain`) the rows in `SEED_SCHOOLS` from `src/lib/constants/schools.ts` — one entry at launch: `{ name: "University of Illinois Urbana-Champaign", slug: "uiuc", emailDomain: "illinois.edu" }`. The script follows the existing `scripts/db/` wrapper style and is run by the user, never autonomously.

---

## UI changes

- **Auth terminal** (`src/app/(auth)/`): the login and signup screens gain a "continue with Microsoft" action beside GitHub. The existing `GithubAuthMode` sign-in/link split generalizes — either a sibling `MicrosoftAuthMode` or a provider-parameterized refactor of the shared button, whichever the existing component structure makes smaller. School-specific copy ("use your `@illinois.edu` account to verify your school") appears on the signup screen only.
- **Dashboard**: a school card in the profile shell showing verified school + email, or a "verify your school" prompt that starts the Microsoft link flow. The sidebar gains an arena visibility toggle mirroring `sidebar-visibility-toggle.tsx`, wired to a `setArenaVisibility` action; the toggle is disabled with an explanatory hint until the profile is school-verified and GitHub-linked, since visibility without eligibility is a lie.
- **Actions**: `setArenaVisibility` via `createAuthenticatedAction`, calling `src/server/services/candidate-profile/set-arena-visibility.ts`, which asserts the eligibility invariant server-side before flipping the flag.

No new routes: linking starts from the dashboard, and the OAuth callback is Better Auth's own.

---

## Open questions

- **Should the signup screen lead with Microsoft for the UIUC launch?** The growth funnel wants school email first, GitHub second (verify → link → play). The current terminal leads with GitHub. Copy and ordering decision, zero code shape impact.
- **What happens when a student graduates and loses the mailbox?** `schoolVerifiedAt` never expires in this series. If campuses should be students-only, verification needs an expiry and a re-verification nudge — deferred until any campus is old enough for it to matter.
- **Domain aliases.** Some schools have several student domains. `emailDomain` is unique per row today; a second domain for the same school would need either a second row (wrong — splits the campus) or an alias table. Deferred until a school with aliases is seeded.
