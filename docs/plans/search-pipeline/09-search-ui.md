# 09 — Search UI

## Goal

The recruiter-facing search page: a query box, results with verdict badges, and a drill-down to the actual evidence.

## Depends on

`08-ranking-and-explanation.md`.

---

## Missing prerequisites

The app has no authenticated surface at all today. Before this page can exist:

| Missing | Current state |
|---|---|
| Sign-in page | Better Auth is fully wired — config, Next handler at `src/app/api/auth/[...all]/route.ts`, `getUser()` helper, browser client. There is **no `/login` page**. `src/middleware.ts` already redirects to `/login`, which 404s. |
| Route protection | `src/middleware.ts` has `const PROTECTED_ROUTES: string[] = []` — an empty array, so the matcher runs and immediately falls through on every request. |
| Any dashboard | `src/app/` contains the landing group, root layout, `not-found.tsx`, and the auth catch-all. Nothing else. |
| Access control | There are no roles — PR 01 dropped them. `/search` is gated on **authentication only**: every signed-in user can search. |

Either fold these into this PR or land them first. They are not optional — without route protection, a search page over candidate data is publicly readable.

---

## Route structure

```text
src/app/(dashboard)/
├── layout.tsx                      auth gate
└── search/
    ├── page.tsx                    thin shell, reads searchParams
    ├── actions.ts                  runSearchAction
    └── components/
        ├── search-input.tsx        "use client"
        ├── search-intent-chips.tsx "use client" — editable parsed filters
        ├── search-results.tsx      server
        ├── candidate-result-card.tsx
        ├── claim-verdict-badge.tsx
        ├── evidence-drawer.tsx     "use client"
        └── score-breakdown.tsx
```

Per `.claude/rules/api-conventions.md`: `page.tsx` is a server component and a thin routing shell — no data fetching, no business logic. It reads `searchParams` and renders a server component that calls the search service directly. Client components never fetch the Hono API; the web app talks to the database through server actions and server components.

Search state lives in the **URL**, not in a store. A recruiter needs to share a search with a hiring manager, and a Zustand store cannot be pasted into Slack.

---

## The interface problem

Standard search UI patterns are a bad fit here, and it is worth being explicit about why.

A normal search result is a document — the recruiter reads it and judges it. Here, the result is a **person plus a set of evidentiary claims about them**, and the evidence is the differentiator. A result card that shows only a name, headline, and match score throws away the entire product.

Three consequences:

**1. Verdicts belong on the card, not behind a click.** If a recruiter has to open a drawer to learn that the Go claim is corroborated, they will scan on name and score like every other tool, and the pipeline was pointless.

**2. "Unverified" must be visually neutral.** This is the fairness constraint reaching the UI, and it is where it is easiest to break. A green check next to `Corroborated` and a red X next to `Unsupported` would teach recruiters — in about four seconds — that unverified means dishonest.

Use a neutral treatment with explicit copy:

| Verdict | Treatment | Copy |
|---|---|---|
| `Corroborated` | Positive, filled | "Verified from public GitHub activity" |
| `PartiallyCorroborated` | Positive, outlined | "Partially supported by public activity" |
| `Unsupported` | **Neutral grey, same visual weight** | "No public data available to check this" |
| `Contradicted` | Cautionary, understated | "Public activity doesn't match the stated period" |
| `NotVerifiable` | Muted | "Not checkable from code history" |

Note the `Unsupported` copy: *no public data available*, not *unverified*, and certainly not *unproven*. It says what happened — we looked and there was nothing to look at — and locates the limitation in our data rather than in the candidate.

The most common real result for a strong senior candidate is a card of grey badges. If that reads as a weak candidate, the design has failed.

**3. Contradictions need care.** A false `Contradicted` can cost someone a job. Show it, understated, always with the underlying evidence one click away and the `adjudicatedAt` date visible. Never summarize a person as "contradicted."

---

## Result card

```text
┌──────────────────────────────────────────────────────────────┐
│  Dana Okafor                                        0.87     │
│  Backend engineer · 8 yrs · Remote (EU)                      │
│                                                              │
│  ✓ Go — verified from public GitHub activity                 │
│  ✓ Distributed systems — verified                            │
│  ○ Team leadership — no public data available to check this  │
│                                                              │
│  Matched: "rebuilt payments pipeline in Go, cutting…"        │
│           acme/gateway · 412 commits · Q1 2022 – Q1 2024     │
│                                                              │
│  [ View evidence ]              Last checked 3 days ago      │
└──────────────────────────────────────────────────────────────┘
```

`matchedChunks` from PR 07 are shown because they answer "why is this person here at all," which is the recruiter's first question. `adjudicatedAt` is surfaced because a verdict is a snapshot, and a three-month-old judgement should not be presented as current fact.

---

## Intent chips

The parsed `SearchIntent` from PR 07 renders as editable chips above the results:

```text
Searching:  [Go ×] [Rust ×] [Remote ×] [8+ years ×]     + Add filter
```

This exists because a misparse is otherwise invisible. If the query understanding step invents a location filter, the recruiter sees fewer results and has no idea why — they will conclude the product has no candidates rather than that it misread them. Chips turn a silent failure into a visible, correctable one.

Removing a chip re-runs the search with that filter dropped. Because state is in the URL, this is a navigation, not a mutation.

---

## Evidence drawer

Opened from any verdict badge:

- The claim's `statement` and its `sourceQuote` — the verbatim resume text it came from, so the recruiter sees what the candidate actually wrote versus what we extracted
- The verdict, confidence, and `rationale` from PR 06
- `citedEvidence` — real repositories and commits, as links out to GitHub
- The `scoreBreakdown` from PR 08, showing how each term contributed
- `adjudicatedAt` and the `modelId` that produced the verdict (PR 06 provenance)

The last one is small but load-bearing for an internal reviewer working a disputed verdict: under dynamic routing, two verdicts on the same candidate can come from different models. Surfacing `modelId` turns "why does this look wrong" into a question with an answer. Whether recruiters see it or only internal reviewers do is a product call — see Open questions.

The `sourceQuote` matters more than it looks. It is the difference between "the system says they claimed X" and showing the sentence they wrote. It is also the fastest way for a recruiter to spot an extraction error rather than blaming the candidate for one.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/app/(dashboard)/layout.tsx` | **new** — auth gate |
| `src/app/(dashboard)/search/page.tsx` | **new** — thin shell |
| `src/app/(dashboard)/search/actions.ts` | **new** |
| `src/app/(dashboard)/search/components/*` | **new** — 7 components |
| `src/app/(auth)/login/page.tsx` | **new** — if not landed separately |
| `src/middleware.ts` | populate `PROTECTED_ROUTES` |
| `src/lib/constants/search-ui.ts` | **new** — verdict display config |
| `src/lib/enums/search.ts` | **new** — `SearchResultDensity` etc. |

---

## Conventions

From `CLAUDE.md` and `.claude/rules/components.md`:

- **Phosphor icons only**, via `@phosphor-icons/react/ssr` in server components (as the landing page does). Never `lucide-react`.
- **Semantic Tailwind tokens only** — `text-muted-foreground`, `bg-primary`, `border-border`. Never raw palette classes. This matters for the neutral-verdict requirement: `text-muted-foreground` is the correct token for `Unsupported`, and it stays correct in dark mode.
- **`cursor-pointer` on every clickable element.**
- **Discriminated union props for distinct modes** — the verdict badge is a natural fit, keyed on `ClaimVerdict`.
- **Named sub-components**, defined above the exported component in a `Sub-components` section.
- Section order: Imports → Enums → Types → Constants → Helpers → Sub-components → Component.
- `"use client"` only where interactivity demands it. Cards and results are server components.

Follow the existing landing-page pattern of a domain triple created together — `src/lib/enums/search.ts`, `src/lib/types/search.ts`, `src/lib/constants/search-ui.ts` — as `LandingSectionId` / `LandingNavLink` / `LANDING_NAV_LINKS` do.

Server actions use `createAuthenticatedAction` from `src/server/action-helpers.ts`, which already handles auth, Zod validation, and typed-error mapping into `ActionResult`. It has no call sites yet; this is its first.

---

## Key decisions

**Verdicts on the card, not behind a click.** Otherwise the product degenerates into a scored list.

**`Unsupported` is visually neutral with explicit copy.** The fairness constraint, at the surface where users actually form judgements.

**Search state in the URL.** Shareable, bookmarkable, back-button-correct.

**Intent chips are editable.** Converts silent misparse into visible correction.

---

## Rejected alternatives

- **Green/red verdict semantics.** Rejected: trains recruiters to read absence as dishonesty within seconds of first use.
- **A single "trust score" per candidate.** Rejected: collapses per-claim nuance into one number, and a number that goes down when we simply could not see someone's work is indefensible.
- **Infinite scroll.** Rejected: recruiters compare candidates and need stable positions; infinite scroll breaks the back button and makes "the fourth result" meaningless.
- **Zustand for search state.** Rejected: not shareable. `zustand` is installed and unused; this is not the reason to start.
- **Client-side fetching from the Hono API.** Rejected: violates the repo's boundary rule — the web app never fetches Hono routes.

---

## Verification

1. Sign in as any user; confirm `/search` renders. Confirm the signed-in user does not appear in their own results.
2. Sign out and hit `/search` directly; confirm redirect to a `/login` page that exists.
3. Run a query; confirm chips reflect the parse and removing one re-runs correctly.
4. Confirm a result whose claims are all `Unsupported` does not read as a warning — show it to someone unfamiliar with the project and ask what the grey badges mean. If they say "unverified/suspicious" rather than "we couldn't check," the copy or the styling is wrong.
5. Confirm the evidence drawer's cited links resolve to real GitHub pages.
6. Confirm `sourceQuote` appears verbatim in the candidate's resume.
7. Copy the URL mid-search into a new browser; confirm identical results.
8. Test in dark mode; confirm verdict styling stays neutral and legible.
9. Keyboard-navigate the results and drawer; confirm focus management and screen-reader labels on badges. A colour-only verdict signal is inaccessible — badges need text, not just colour.

---

## Open questions

- **Does a searcher see themselves in their own results?** New, and created by dropping roles: the people being searched are now the people searching. Nothing in PR 07 excludes the requesting user, because role separation previously made it impossible. It needs a `ne(candidateProfile.userId, currentUserId)` in the retrieval query — or a deliberate decision that seeing yourself is fine and possibly useful, since it shows a candidate how they rank. **Settle this before PR 07's query is written**, not after.
- **Do candidates see their own verdicts?** Strong argument for yes — it is the only way they can correct a misparsed resume. Also makes verdicts contestable. With one role this is no longer a role branch but a per-view decision: the same person is both subject and searcher, so it is about which surface they are on. Interacts with the appeals question in PR 06.
- **Is `modelId` recruiter-visible or internal-only?** Showing it is maximally transparent, but "a model called `kimi-k3` decided this about you" is not information most recruiters can act on, and it invites misplaced confidence in model names over evidence. Leaning internal-only, surfaced in an admin view rather than the recruiter drawer.
- **Are recruiters told which candidates they have already viewed?** Useful for them; a surveillance signal for candidates.
- **Should contradictions be visible to searchers at all, or to the candidate first?** Showing them is transparent; a false positive is costly and invisible to the person it harms. Without roles there is no user type to hang the asymmetry on, so it becomes a question about which view is being rendered.
- **Shortlisting and outreach** — the README describes both. Out of scope here, but the result card is where they will attach.
- **Do we show a candidate's rank position?** Useful context, but it invites the product to be read as an objective ranking of people rather than of query fit.
