# 09 — Search UI

## Goal

The recruiter-facing search page: a query box, results with verdict badges, and a drill-down to the actual evidence.

## Depends on

`08-ranking-and-explanation.md`.

---

## Prerequisites

All landed before this PR, in PRs 07 and 08:

| Needed | Where it is |
|---|---|
| Sign-in page | `src/app/(auth)/login/page.tsx`, alongside `signup/` and a shared `auth-panel`. |
| Route protection | `src/middleware.ts` has `PROTECTED_ROUTES = [AppRoute.Dashboard]`, which covers `/dashboard/search` by prefix. |
| Dashboard | `src/app/dashboard/` — layout, page, actions, and six components. |
| Access control | There are no roles — PR 01 dropped them. `/dashboard/search` is gated on **authentication only**: every signed-in user can search. |

This PR therefore replaces the PR 07 recall harness rather than creating a page.

---

## Route structure

```text
src/app/dashboard/                  the layout here is the auth gate
└── search/
    ├── page.tsx                    thin shell, reads q and drop
    └── components/
        ├── search-terminal-shell.tsx   server — gate, validation, first paint
        ├── search-terminal.tsx         terminal-buffer.tsx
        ├── terminal-line.tsx           terminal-intent-line.tsx
        ├── terminal-prompt.tsx         terminal-caret.tsx
        ├── search-status-line.tsx      candidate-card.tsx
        ├── candidate-card-header.tsx   candidate-card-section.tsx
        ├── candidate-card-verdicts.tsx candidate-verdict-badge.tsx
        ├── candidate-card-repositories.tsx
        ├── candidate-card-match-reason.tsx
        ├── candidate-card-details.tsx  candidate-detail-verdicts.tsx
        ├── candidate-detail-evidence-links.tsx
        ├── candidate-card-score-breakdown.tsx
        └── candidate-card-skeleton.tsx candidate-card-reveal.tsx

src/app/api/search/stream/route.ts  the SSE endpoint the terminal reads
```

There is no route group: the shipped route is `src/app/dashboard/search/`, and
`AppRoute.Search` is `/dashboard/search`. There is no `actions.ts` — nothing on
this page mutates.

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

| Verdict | Label | Badge | Copy |
|---|---|---|---|
| `Corroborated` | Corroborated | `secondary` | "Verified from public GitHub activity." |
| `PartiallyCorroborated` | Partly corroborated | `secondary` | "Partly supported by public activity." |
| `Unsupported` | Couldn't check | `outline` | "No public data available to check this." |
| `Contradicted` | Conflicts with evidence | `outline` | "Public activity doesn't match the stated period." |
| `NotVerifiable` | Not checkable | `outline` | "Not checkable from code history." |

An earlier draft of this page rendered verdicts as fixed-width tokens with **no
`Record<ClaimVerdict, className>` at all** — the absence was the guarantee. That
was right for a monospace grid, where column position bought scannability for
free. It is wrong on a card: with no grid, undifferentiated grey text is *worse*
for the fairness goal, because a reader who cannot tell "we checked this" from
"we couldn't look" falls back to name and score, which is the exact degeneration
this section exists to prevent.

So there is a map, and it is narrow. It lives file-local in
`candidate-verdict-badge.tsx`, is not exported, and the component takes one prop
— no variant, no tone, no `className` — so no caller can make one verdict
outrank another. **The variant encodes whether our data could speak, never how
good the person is.** Two departures from `claim-verdicts-card.tsx`, which maps
the same enum for the candidate's own dashboard:

- `Corroborated` is `secondary`, not `default`. `default` resolves to
  `bg-primary`, which in this theme is GitHub green — the green-beside-grey the
  section above argues against.
- `Contradicted` is `outline`, not `destructive`. On the candidate's own
  dashboard red is a call to action for the one person who can correct it. On a
  recruiter's search page the only available action is rejection, and that is
  precisely the cost a false verdict imposes. The word carries it.

`CLAIM_VERDICT_LABELS` is reused now that a badge wraps to its content; the
23-character objection was a monospace-column objection. The sentences live in
`CLAIM_VERDICT_EXPLANATIONS`, in the claims domain rather than the search one,
because they say what a verdict means anywhere it is shown.

Note the `Unsupported` copy: *no public data available*, not *unverified*, and certainly not *unproven*. It says what happened — we looked and there was nothing to look at — and locates the limitation in our data rather than in the candidate.

The most common real result for a strong senior candidate is a card of grey badges. If that reads as a weak candidate, the design has failed.

**3. Contradictions need care.** A false `Contradicted` can cost someone a job. Show it, understated, always with the underlying evidence one click away and the `adjudicatedAt` date visible. Never summarize a person as "contradicted."

---

## Result card

The prompt and the log are a terminal; a person is not a log line. The buffer
stays one chronological scroll, but a result inside it is a card — reading
someone's work in a fixed-width column costs more than the aesthetic is worth:

```text
❯ senior backend eng, go or rust, who shipped distributed systems

  search --lang=go --lang=rust
  understood as: backend engineer with distributed systems ownership
  Found 12 people.

  ┌───────────────────────────────────────────────────────────────┐
  │ [1]  Dana Okafor  ⌄                              0.87 fit     │
  │      Go, Rust, TypeScript · 7 public repositories             │
  │                                                               │
  │      WHY THIS MATCH                                           │
  │      ▏Rebuilt the payments pipeline in Go, cutting p99…       │
  │      ( Repository summary )                                   │
  │                                                               │
  │      VERIFIED CLAIMS                                          │
  │      Go                ▐Corroborated▌  Verified from public…  │
  │      Distributed sys   ▐Corroborated▌  Verified from public…  │
  │      Team leadership   (Couldn't check) No public data…       │
  │                                                               │
  │      REPOSITORIES                                             │
  │      dana/ledger-core                                      ↗  │
  │      Event-sourced double-entry ledger.                       │
  │      Go, Protobuf · 412 commits · active Aug 2025 · ★ 1.2k    │
  └───────────────────────────────────────────────────────────────┘

❯ █
```

An earlier draft of this mock used `✓` beside corroborated claims and `○` beside
unchecked ones. Both are gone: `✓` is valenced and `○` beside it reads
unambiguously as "not ticked", which is the exact inference the section above
exists to prevent. That rule survives, narrowed: **no glyph ever renders beside
a verdict.** The only marks on the surface are non-valenced affordances — a
disclosure caret, an external-link arrow, a star beside a star count — and none
of them is the sole carrier of any meaning.

The score is a muted `0.87 fit` beside the rank, not `0.8713` and not `87%`. The
weights in `src/lib/constants/search.ts` are documented as hand-tuned and
provisional until there is a golden set, so a percentage would assert a
calibration that does not exist. Rank is the real claim; four decimals and the
full breakdown live behind `open N`.

**Repositories are structured, not prose.** `profile_chunk.source_id` already
points at `github_repository.id` for `repo_summary` chunks and at
`${repositoryId}:${quarterKey}` for `commit_cluster` ones, so
`loadCandidateRepositories` resolves them to real rows — languages, the
candidate's own commit count, last push, topics. Regexing this back out of chunk
text would have been the alternative, and it would rot the first time a chunk
template changed. The service filters `isPrivate = false` **and**
`isFork = false`, and takes attribution from the `github_account` join rather
than the caller's id list: claim citations are gathered over private
repositories on purpose, and this is the query where that would otherwise leak.

`matchedChunks` from PR 07 answer "why is this person here at all", which is the
first question a reader has.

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

## Evidence, expanded inline

`open 3` — or clicking the `[3]` header — expands the evidence **in place**, the
way `git log -p` does, rather than in a drawer. Appending it to the end of an
append-only buffer would strand it dozens of lines below the person it describes,
and `close 3` would then mean deleting from that buffer, which is incoherent.

The cost of the inline choice is zero: neither `sheet` nor `drawer` is installed,
so this avoids a dependency rather than discarding one.

An expansion shows:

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
| `src/lib/{enums,types}/event-stream.ts`, `constants/event-stream.ts` | **new** — the SSE envelope |
| `src/lib/helpers/event-stream/*` | **new** — frame encode, parse, decode |
| `src/server/streaming/create-event-stream-response.ts` | **new** — generator → `Response` |
| `src/hooks/use-event-stream.ts` | **new** — `fetch` + `AbortController`, never `EventSource` |
| `src/app/api/search/stream/route.ts` | **new** — the pipeline, streamed |
| `src/lib/{enums,types,constants}/search-terminal.ts` | **new** — the domain triple |
| `src/lib/helpers/search/*` | **new** — reducer, command parser, intent overrides, tokens |
| `src/app/dashboard/search/page.tsx` | rewritten — reads `q` and `drop` |
| `src/app/dashboard/search/components/*` | **new** — 11 components; the four harness files are deleted |
| `src/lib/schemas.ts` | + the stream message union and drop schema |
| `src/lib/enums/routes.ts` | + `AppRoute.SearchStream` |

Named `search-terminal`, not `search`: `src/lib/types/search.ts` already exists
and owns the *pipeline* contract, and a render model does not belong beside a
service contract. `SearchResultDensity` is **not** created — a full terminal has
no density toggle, and an unused enum is dead code.

---

## Conventions

From `CLAUDE.md` and `.claude/rules/components.md`:

- **Phosphor icons only**, via `@phosphor-icons/react/ssr` in server components (as the landing page does). Never `lucide-react`.
- **Semantic Tailwind tokens only** — `text-muted-foreground`, `bg-primary`, `border-border`. Never raw palette classes. This matters for the neutral-verdict requirement: `text-muted-foreground` is the correct token for `Unsupported`, and it stays correct in dark mode.
- **`cursor-pointer` on every clickable element.**
- **Discriminated union props for distinct modes** — `SearchTerminalLine` is one union over `TerminalLineKind`, switched in one place. `CandidateVerdictBadge` goes further and takes **one** prop, so no caller can style a verdict at all.
- **Named sub-components**, defined above the exported component in a `Sub-components` section. Where two files need the same one — `CandidateCardSection` — it moves to its own file rather than being copied.
- Section order: Imports → Enums → Types → Constants → Helpers → Sub-components → Component.
- `"use client"` where interactivity demands it. The components under it join the client graph by import, so the directive is on the interactive files rather than on all of them.

Follow the existing landing-page pattern of a domain triple created together — `src/lib/enums/search-terminal.ts`, `src/lib/types/search-terminal.ts`, `src/lib/constants/search-terminal.ts` — as `LandingSectionId` / `LandingNavLink` / `LANDING_NAV_LINKS` do.

This page has no server actions: every interaction is a read, a navigation, or a
buffer toggle. (`createAuthenticatedAction` is not new either way —
`src/app/dashboard/actions.ts` already uses it three times.)

**The prompt uses no shadcn primitive**, and that is the narrow claim: shadcn
`Input` ships `border rounded-md h-9 px-3 shadow-xs`, every one of which would
have to be stripped, and a primitive whose entire visual contract you override
is not a primitive. This leans on the components rule's own escape hatch — a raw
element is acceptable when it intentionally carries no such design.

The cards are the opposite case and use `Card`, `Badge`, `Skeleton`,
`Separator`, `BlurFade` and `AnimatedShinyText` as shipped. Nothing new was
installed. `tooltip` was considered for the verdict explanations and rejected —
unusable on touch, and that sentence is the single most important one on the
card for the fairness constraint, so it belongs visible rather than hover-gated.
`collapsible` was rejected because Radix owns its own open state and would fight
`state.openLineIds`, which `open N` / `close N` / clicking the header all
resolve through.

---

## Key decisions

**The page is one terminal; the results in it are cards.** The prompt, the
chronological buffer, and `open N` / `close N` / `clear` / `help` all stay — one
scroll, in the order things happened. What changed is that a person is rendered
as a structured card rather than as aligned columns. The original argument for
columns was that fixed-width alignment made verdicts scannable without assigning
valence, so no colour vocabulary had to be policed. That trade stopped paying
once repositories, languages and commit counts needed to be on the surface: a
recruiter reading "what has this person built" in a 4ch gutter is reading a log,
not evaluating someone. The neutrality constraint is now held by the badge map
above instead — narrow, file-local, and encoding only whether we had data.

**Verdicts on the card face, not behind a click.** Otherwise the product
degenerates into a scored list.

**`Unsupported` is visually neutral with explicit copy**, and once per run — not
once per card — a footnote says what "Couldn't check" means and that it counts
against nobody. The fairness constraint, at the surface where users actually
form judgements.

**The pipeline log is real, and it is no longer on the page.** It was: four
lines of `184 vector · 61 full-text → 50 candidates` and `top 15` and elapsed
milliseconds. Every number was true, and none of it was information a recruiter
could act on — it was our telemetry rendered as their interface. It collapses to
one plain-language sentence that rewrites in place, still driven by real stage
boundaries: the copy changes only when the server says the stage changed, and
the wire carries the stage alone, never a sentence and never a count.

Two consequences. The **pgvector iterative-scan warning is gone from the
stream** — a fact about this database's extension version, kept as a
`console.warn`. The **rerank degradation stays**, reworded to name its
consequence ("these matches are in search order rather than our best order")
rather than its component, because it is the one pipeline fact that changed what
the reader is looking at.

**Results stream one person per frame.** The route emits them back to back with
no pacing; the stagger on screen is a capped CSS transition delay, not a
progress indication. Pacing the stream to make the fade look better would be the
one fabrication this page cannot afford.

**The stream is a Next route handler, not Hono.** `CLAUDE.md` says the web app
never fetches Hono routes, and independently Hono is not reachable: its
`authMiddleware` is never applied, the Better Auth cookie is host-scoped to the
web app with `sameSite: lax`, CORS is `/api/*`-only, and `EventSource` cannot
carry a bearer token. Same origin removes all of it. The helper layer is
web-standard `Request`/`Response`, so a Hono route could adopt it unchanged.

**`fetch` + `AbortController`, never `EventSource`.** `EventSource` reconnects on
its own, and every reconnect re-runs a paid Voyage rerank — a backgrounded tab
would become a spend loop. The same reasoning puts `signal.aborted` checks
between pipeline stages: a closed tab should not buy the rerank.

**Search state in the URL.** Shareable, bookmarkable, back-button-correct.

**Intent tokens are removable.** Converts silent misparse into visible
correction. Drops ride in their own repeated `drop` parameter and are applied
*after* the intent cache read, so removing a filter costs zero model calls.

---

## Rejected alternatives

- **Green/red verdict semantics.** Rejected: trains recruiters to read absence as dishonesty within seconds of first use.
- **A single "trust score" per candidate.** Rejected: collapses per-claim nuance into one number, and a number that goes down when we simply could not see someone's work is indefensible.
- **Infinite scroll.** Rejected: recruiters compare candidates and need stable positions; infinite scroll breaks the back button and makes "the fourth result" meaningless.
- **Zustand for search state.** Rejected: not shareable. `zustand` is installed and unused; this is not the reason to start.
- **Client-side fetching from the Hono API.** Rejected: violates the repo's boundary rule — the web app never fetches Hono routes. `.claude/rules/api-conventions.md` should have its read exception widened to read "polling/SSE/WebSocket reads" so the next reader does not have to re-derive this.
- **A client-side animated stage log.** Rejected: it is the cheap version, and it fabricates timings in the one product that cannot afford to fabricate anything. The status line that replaced the real log is still server-driven for the same reason — it changes only on a real stage boundary.
- **A progress bar.** Rejected: four discrete stages with no percentage inside any of them, and that is still true now that the stages are named in prose rather than printed with counts.
- **Fifteen skeleton cards while the shortlist builds.** Rejected: `SEARCH_RERANK_TOP_K` is a ceiling, not a prediction, and laying out fifteen outlines before returning two people is the same fabrication as a fake progress bar. Three placeholders, and only from `rerank` onward — during "reading your query" there is nothing yet to promise.
- **Deriving the entrance stagger from arrival time.** Rejected: the route emits result frames in a tight loop, so they land in one chunk and a per-arrival delay would be zero for all of them. The delay comes from the rank, capped, and is honestly a transition rather than a claim about when anything happened.
- **Regexing repository facts out of chunk text.** Rejected: `buildRepositorySummaryChunk` writes `Languages: …` and `N commits by the candidate` as prose, so parsing it back is possible and rots the first time that template changes. `source_id` already names the row; resolving it is both cheaper and durable.
- **Building on `src/shadcn-components/terminal.tsx`.** Rejected: it wraps children in `<pre><code>` (so buttons, headings and `<dl>`s cannot live there), keys its sequence by array index, and its `completeItem` only advances on an exact index match — under a live stream `activeIndex` can point past the end and the sequence deadlocks. It is a scripted-demo state machine and the mismatch is not tunable. Left untouched for the landing page.

---

## Verification

1. Sign in as any user; confirm `/dashboard/search` renders. The searcher **does** still appear in their own results — self-exclusion is deferred, per the comment in `retrieve-candidates.ts` — so confirm instead that their own row is annotated `(you)` rather than appearing unexplained.
2. Sign out and hit `/dashboard/search` directly; confirm redirect to `/login`.
3. Run a query; confirm chips reflect the parse and removing one re-runs correctly.
4. Confirm a result whose claims are all `Couldn't check` does not read as a warning — show it to someone unfamiliar with the project and ask what the outlined badges mean. If they say "unverified/suspicious" rather than "we couldn't check," the copy or the badge variant is wrong. Specifically confirm that no `Contradicted` badge renders red and no `Corroborated` badge renders green.
5. Confirm the expanded evidence's cited links resolve to real GitHub pages.
6. Copy the URL mid-search into a new browser; confirm identical results and that any `drop` survived.
7. Test in dark mode; confirm verdict styling stays neutral and legible.
8. Keyboard-navigate the results and expansions; confirm focus management and that the disclosure headers carry `aria-expanded`. A colour-only verdict signal would be inaccessible — here the signal is a word, so it survives.
9. **Stream, before any UI.** `curl -N` the endpoint with a session cookie and confirm frames arrive *incrementally* rather than in one chunk — that is what proves `no-transform` and `X-Accel-Buffering` are doing their job. Confirm the `status` frames carry a stage and nothing else, that one `result` frame arrives per person with a server-assigned `ordinal`, and that a `done` frame terminates.
10. **Degradation.** Break the Voyage key and confirm the page shows the plain-language ranking notice and still renders recall-order results. Confirm the pgvector iterative-scan message appears in the **server log** and nowhere on the page.
11. **Cache.** Re-run an identical query and confirm it returns without a second model call. Requires a reachable Redis; with none, the cache degrades to a miss by design and the search still runs. Note this is no longer visible on the page — the `cached` token went with the log — so check Redis or the intent-cache logging.
12. **No private repositories.** The highest-risk path in this change: claim citations are gathered over private repositories, and those ids now reach a rendering query for the first time. Find a candidate with a private repo cited by a verdict and confirm it appears in **no** Repositories section and in no cited-evidence link.
13. With a screen reader: confirm the status line announces on each of its four changes and not more, that results are not announced individually, that the skeleton placeholders are silent, and that heading navigation reaches every candidate name.
14. With OS reduced-motion enabled: confirm no shimmer on the status line and no blur-fade on the cards, with identical copy and identical ordering.

### `sourceQuote` is not shown, and that is a gap

The earlier draft of this doc had the drawer show `sourceQuote` — the verbatim
resume text a claim came from — which is the fastest way for a reader to spot an
*extraction* error rather than blaming the candidate for one. It is not in this
PR: `sourceQuote` lives on `profile_claim` and is not selected by
`load-claim-verdicts.ts`, so `SearchClaimVerdict` never carries it. Widening that
select is a small, worthwhile follow-up.

---

## Known regression

SSR narrows. The PR 07 harness server-rendered its results outright. With a
single streaming execution path, the shell still server-renders the boot banner,
the echoed prompt, and any validation error — but the results themselves are
JavaScript-dependent. That is the price of one execution path instead of two,
and it is stated here rather than left for someone to discover.

---

## Open questions

- **Does a searcher see themselves in their own results?** **Deferred, deliberately.** They do. `retrieve-candidates.ts` still returns the viewer, and the reversal (`ne(candidateProfile.userId, viewerUserId)`) is named in a comment there. Rather than leave it a mystery, this PR annotates the viewer's own row `(you)` — so the behaviour is legible while the decision stays open. Also useful dogfooding: it shows a candidate how they rank.
- **Do candidates see their own verdicts?** Strong argument for yes — it is the only way they can correct a misparsed resume. Also makes verdicts contestable. With one role this is no longer a role branch but a per-view decision: the same person is both subject and searcher, so it is about which surface they are on. Interacts with the appeals question in PR 06.
- **Is `modelId` recruiter-visible or internal-only?** Showing it is maximally transparent, but "a model called `kimi-k3` decided this about you" is not information most recruiters can act on, and it invites misplaced confidence in model names over evidence. Leaning internal-only, surfaced in an admin view rather than the recruiter drawer.
- **Are recruiters told which candidates they have already viewed?** Useful for them; a surveillance signal for candidates.
- **Should contradictions be visible to searchers at all, or to the candidate first?** Showing them is transparent; a false positive is costly and invisible to the person it harms. Without roles there is no user type to hang the asymmetry on, so it becomes a question about which view is being rendered.
- **Shortlisting and outreach** — the README describes both. Out of scope here, but the result card is where they will attach.
- **Do we show a candidate's rank position?** Useful context, but it invites the product to be read as an objective ranking of people rather than of query fit.
