# 05 — Workspace tools, facts-only compare, and citations

## Context

After [02](02-copilot-core.md), the copilot can find an assessment by name and read deep into it. [04](04-copilot-actions.md) added the reads it needs to act (roles, role pipelines, leads, briefs) and the proposal tools. It still cannot answer the questions that make it org-wide:
- *"Which Backend leads have stalled for a week?"*
- *"Which take-homes are overdue?"*
- *"Put Priya and Marcus side by side."*

This PR adds the remaining workspace tools that answer them, a `compare` tool that lays out facts without a verdict, and the `CopilotRankingPolicy` hook that will let ranking arrive later without a rewrite. It also turns every entity the copilot names into a **citation chip** that links to the page in the app. The citations are indexed on the server, and only internal links are rendered.

With 04's `get_lead` and this PR's `get_candidate`, the **context pill** from 02 also goes onto the lead and candidate pages.

## Depends on

- [02](02-copilot-core.md): `buildCopilotTools`, `requireCopilotAssessment`, `search-copilot-entities.ts`, `copilotMessagePayloadSchema`, the `done` frame, `resolveCopilotFocus`, and `CopilotContextPill`.
- [03](03-focused-canvas-polish.md): turn grouping, `COPILOT_TOOL_ENTITY_ARG`, `CopilotRankingPolicy` with `COPILOT_DEFAULT_RANKING_POLICY` and `COPILOT_POLICY_FOOTNOTE`, `COPILOT_FOCUS_STARTERS`, and the greeting empty state the domain starter cards slot into.
- [04](04-copilot-actions.md): `build-workspace-tools.ts` with `list_roles`, `get_role_pipeline`, `get_lead`, `list_briefs` and `get_brief`; `CopilotEntityKind.Lead` and `Brief` in search and focus; the proposal tools, which gain `cite` here like every other tool.
- Org services, every one of which already takes `{ organizationId, actorUserId, … }` and has no Next.js imports, so the Hono process can call them:

| Service | Path |
|---|---|
| `listWorkspaceCandidates` | `src/server/services/candidates/list-workspace-candidates.ts` |
| `loadCandidatePerson` | `src/server/services/candidates/load-candidate-person.ts` |
| `listCandidateLeads` | `src/server/services/leads/list-candidate-leads.ts` |
| `listOrganizationAssessments` | `src/server/services/assessments/list-organization-assessments.ts` |

- The route builders in `src/lib/helpers/routes/build-org-route.ts`: `buildOrgCandidateRoute`, `buildOrgAssessmentRoute`, `buildOrgRoleRoute`, `buildOrgLeadRoute`, `buildOrgBriefRoute`.
- `ASSESSMENT_DETAIL_SECTION_PARAM` (`src/lib/constants/assessments.ts`) and `AssessmentDetailSection` (`src/lib/enums/assessments.ts`).
- `MarkdownContent` (`src/shared-components/markdown-content.tsx`).

## Reconciliation with what shipped

- **`MarkdownContent` renders every link as `target="_blank"`** with whatever `href` the Markdown carried. Tool results include text written by candidates: commit messages, transcripts, resumes and lead notes. So a prompt-injected `[click here](https://evil.example)` in the model's answer is a live external link today. The copilot must not render it.
- **Doc 11's evidence keys (`E:`, `M:`, `C:`) are unqualified.** They were unambiguous with one assessment in scope, but across a workspace `E:123` doesn't say which assessment it belongs to. The key builders are qualified here (below).
- **The claim verdicts on `CandidatePersonDetail.evidence` and `LeadDetail`** (`searchTerminalVerdictSchema`: `verdict`, `confidence`, `rationale`) are model adjudications of resume claims. They are *verification*, not ranking, but they are still model output. They appear in single-entity reads, labeled as such, and are excluded from `compare` (README open question "Are model-derived judgements facts?").
- **`listWorkspaceCandidates` loads the whole tracked list into memory.** The `list_candidates` tool filters and pages in memory for now. The README open question "Large orgs" tracks a SQL-paged variant.

## Workspace tools

They join 04's reads in `src/server/services/copilot/build-workspace-tools.ts`.
- **What each tool adds.** It calls one org service and then **projects** the result to a compact, model-facing row type in `src/lib/types/copilot.ts`. Fields the model has no use for are dropped (menus, form data), long text is trimmed, and each row gets its citation key.
- **Why this isn't a pass-through wrapper.** The projection is the policy: it bounds tokens and decides what the model may see, which exempts these tools from the "no simple wrapper" rule.
- **Foreign ids.** An id outside the org makes the service throw its domain `NotFoundError`, which [01](01-tool-loop-hardening.md) turns into an `isError` result.

| Tool | Input | Service | Returns (projection) |
|---|---|---|---|
| `list_candidates` | `{ query: string \| null, roleId: uuid \| null, cursor: int \| null, limit: int \| null }` | `listWorkspaceCandidates` | `CopilotCandidateRow[]`: candidateProfileId, name, headline, each lead as role + stage + status, latest assessment status; in-memory name `query` filter and offset paging |
| `get_candidate` | `{ candidateProfileId }` | `loadCandidatePerson` | leads, assessments (summary), resume summary and experience trimmed to `COPILOT_RESUME_MAX_CHARS`, verified claims as `{ statement, verdict }` under a `claimVerification` key (no confidence or rationale) |
| `list_assessments` | `{ status: AssessmentStatus \| null, briefId: uuid \| null, updatedSince: iso \| null, needsHumanReview: bool \| null }` | `listOrganizationAssessments` | `CopilotAssessmentRow[]`: id, candidate, brief, status, environment, due/overdue, submitted at, and whether a human review exists |

Notes:
- **Every input schema is strict**, with `.nullable()` for optional fields, in `src/lib/schemas.ts` beside 02's tool inputs.
- **`now` for services that need it** (`loadCandidatePerson`, as with 04's `loadRoleBoard` and `loadLeadDetail`) comes from the turn context, so every tool in one turn agrees on "today".
- **`needsHumanReview`** is `status = submitted` with no human-review row. Today that needs a second query per page; add it to `listOrganizationAssessments` as an optional filter rather than filtering in the tool.
- **Lead notes are member-written, but untrusted all the same.** They arrive through the same `wrapToolResultForModel` fence as every other result.

## `compare`: facts side by side

```ts
compare {
  kind: CopilotCompareKind,            // Assessment | Candidate
  ids: string[],                       // 2..COPILOT_COMPARE_MAX_SUBJECTS (4), deduplicated, order kept
  fields: CopilotCompareField[] | null // null → the kind's default set
}
→ CopilotComparison = {
    kind,
    subjects: { id, label, citationKey }[],               // input order, never sorted
    rows: { field, label, cells: CopilotCompareCell[] }[] // one cell per subject, same order
  }
// CopilotCompareCell = { value: string | number | null, unit: CopilotCompareUnit | null, citationKey: string | null, note: string | null }
```

**Fields.** `COPILOT_COMPARE_FIELDS: Record<CopilotCompareKind, readonly CopilotCompareField[]>` lists every field a kind allows. They are all counts, dates, statuses or durations read from the record:

| Kind | Fields |
|---|---|
| Assessment | status, environment, submitted at, active hours vs expected hours, commit count, pull request count, review thread count, human review present, agent session count\*, prompt count\*, terminal command count\* |
| Candidate | roles and stages, days in current stage, assessments issued / submitted, latest assessment status, last activity |

\* Behavioral fields need behavioral disclosure. Without it the cell is `null` with a `note` ("not captured: Local assessment"). The comparison never fails because one subject lacks data.

**Excluded by construction:** prompt quality scores, metric tiers, claim verdicts, and anything else a model produced. There is no `CopilotCompareField` for them, so the tool can't return them, whatever the prompt says. That is enforced by types, not by the prompt.

**Guards and computation.**
- Every id goes through the kind's scope guard: `requireCopilotAssessment` for assessments, and for candidates `loadCandidatePerson`, which only resolves people with a lead in this org.
- A foreign id fails the whole call with `isError`, naming the bad id. A comparison with a hole in it would mislead.
- The service is `src/server/services/copilot/compare-copilot-subjects.ts`. It computes cells with the same counting helpers the single-entity tools use, so a number in a comparison always matches the number in the overview.

**Rendering.**
- The model is told to render the comparison as a Markdown table in subject order, with the subjects' citation keys in the header and cell keys where given.
- The raw `CopilotComparison` stays on the tool row. [09](09-chat-canvas.md) renders it natively in the canvas, and this PR does not.

## `CopilotRankingPolicy`

03 declared the enum (`src/lib/enums/copilot.ts`, TS-only, single value `FactsOnly`) and `COPILOT_DEFAULT_RANKING_POLICY`. This PR reuses both and does not redeclare them.

The three `Record` sites:

| Constant | Where | FactsOnly value |
|---|---|---|
| `COPILOT_POLICY_PROMPT_RULES` | `src/lib/constants/copilot.ts`, read by `build-copilot-messages.ts` | "Never rank, score, shortlist, recommend or say who is stronger. When asked, present facts side by side with `compare` in the order the user gave, then say the choice is theirs." |
| `COPILOT_POLICY_TOOLS` | `src/lib/constants/copilot.ts`, read by `build-copilot-tools.ts` | every tool except those reserved for ranking policies (none exist yet) |
| `COPILOT_POLICY_FOOTNOTE` | 03, read directly by `copilot-turn.tsx`; becomes a prop once the policy varies | "Facts only. Copilot doesn't rank candidates." |

**Resolving the policy.** `run-copilot-turn.ts` sets it once per turn from `COPILOT_DEFAULT_RANKING_POLICY`. When ranking arrives, that single line becomes an org or role setting (README open question "Where the ranking policy lives"), and adding e.g. `RankWithRubric` fails `tsc` at all three `Record`s until each decides.

**Refusals.** A user asking "who's best?" gets the comparison plus one sentence handing the choice back. This is prompt-driven. There is no refusal classifier.

## Citations

> **As built (2026-10-06).** The server-side collector, `CopilotCitation` and the numbered superscript chips below were never built. The shipped design:
> - The model writes evidence as `[what it is](cite:<key>)` (`COPILOT_CITATION_LINK_SCHEME`), so the key lives only in the link target.
> - `addCopilotCitationTargets` (`src/lib/helpers/copilot/collect-copilot-citations.ts`) collects every key the thread's reads returned. `CopilotAnswerLink` renders a known key as a chip that shows the model's label, and an unknown key as its label alone.
> - A `K:` chip opens its document.
> - `scrubCopilotRawIds` removes any UUID or evidence key the model still writes in prose.
> - Prompt rule 21 forbids ids on screen.

### Keys

| Key | Entity | Emitted by |
|---|---|---|
| `P:<candidateProfileId>` | person | `get_candidate`, `list_candidates`, `get_lead`, `get_role_pipeline`, `compare` |
| `A:<assessmentId>` | assessment | overview, `list_assessments`, `compare` |
| `R:<roleId>` | role | `list_roles`, `get_role_pipeline` |
| `L:<leadId>` | lead | `get_lead`, `get_role_pipeline`, `list_candidates` |
| `B:<briefId>` | brief | `list_briefs`, `get_brief` |
| `A:<assessmentId>/E:<eventId>` · `/M:<metricKey>` · `/C:<sha>` | evidence inside an assessment | the doc 11 assessment tools and `resolve_evidence` |

**Qualifying doc 11's keys.** The evidence-key builders in `src/server/services/copilot/helpers.ts` take the scope and emit fully qualified keys. `resolve_evidence` accepts qualified keys only. The system prompt's citation rule becomes: *"Cite every entity and fact with its key in square brackets, exactly as a tool gave it, e.g. `[P:…]`, `[A:…/E:…]`. Never write URLs. The app turns keys into links."*

### Server-side index

- **Collecting.** `defineCopilotTool<TInput, TResult>` (`src/server/services/copilot/define-copilot-tool.ts`) wraps 01's `defineTool` with a required `cite: (result: TResult) => CopilotCitation[]`. After a successful `execute` it adds the result's citations to the turn's `CopilotCitationCollector`, a `Map<key, CopilotCitation>` created by `run-copilot-turn.ts` and passed into `buildCopilotTools`.
  - `cite` is required, so a new tool can't forget it. 04's reads and proposal tools are rewrapped too; a proposal cites the record it would change (`L:` for lead writes, `R:` for `shortlist_candidate`, `A:` once an issued assessment exists).
  - The collector is orchestration the generic loop doesn't know about, which keeps `tool-completion.ts` free of copilot concepts.
- **Citation shape.** `CopilotCitation` is a discriminated union on `kind: CopilotCitationKind` (`Person | Assessment | Role | Lead | Brief | Evidence`).
  - It carries the target ids and a **server-written label** ("Priya S.", "Priya S. · PR #4", "Marcus L. · transcript 14:02").
  - `Evidence` also carries `assessmentId`, `evidenceKind` (`E | M | C`) and `section: AssessmentDetailSection`, chosen by the tool: `E`/`M` → `WorkingWithAi`, `C` → `Delivered`.
- **Filtering.** When each segment completes, `extractCopilotCitationKeys(text)` (`src/lib/helpers/copilot/extract-copilot-citation-keys.ts`, pure) finds bracketed keys. The segment row stores `citations`: the collector's entries **for keys that are both in the text and in the collector**, in order of first appearance.
- **Invented keys.** A key the model made up is not in the collector, so it gets no chip and renders as plain text.
- **Recovery.** The collector lives only for one turn. A key the model reuses from an earlier turn without re-reading has no entry. That is deliberate: re-cite, or it's plain text.
- **Wire.** The copilot text payload gains `citations: z.array(copilotCitationSchema).default([])`, which is jsonb with no migration. The segment-completion frame and `done` carry the segment's and turn's citations, and the reducer attaches them to the rows.

### Rendering

- **`MarkdownContent` passthrough.** It gains an optional `components?: Components` prop, merged over its defaults. Every existing caller is unchanged. The copilot passes its own `a`.
- **Chips.** `copilot-message.tsx` preprocesses the text, replacing each indexed `[KEY]` with `[n](#copilot-cite-n)`. Numbers are per turn, by first appearance. The copilot `a` renderer matches `#copilot-cite-` and renders a superscript chip: a `Badge` inside a `Link` with a `Tooltip` showing the label.
- **Sources row.** It sits under the turn, listing `(n Label)` chips in order. It is `copilot-sources.tsx`, and clicking a chip navigates in the same tab.
- **Hrefs.** `resolveCopilotCitationHref({ citation, slug })` (`src/lib/helpers/copilot/resolve-copilot-citation-href.ts`, pure) maps each kind to its route builder. Evidence becomes `buildOrgAssessmentRoute(...)?section=<section>`, the side-sheet deep link the assessment page already honors.
- **Any other link** in model text goes through `isInternalOrgHref({ href, slug })` (`src/lib/helpers/copilot/is-internal-org-href.ts`, pure). It parses against a dummy origin, requires same-origin, a pathname starting `/org/<slug>/`, and no protocol-relative or backslash tricks.
  - A pass renders as a Next `Link`, in the same tab.
  - A fail renders as **plain text with no href**, followed by a muted "(link removed)", and never as an `<a>`.
- **Streaming.** The chip preprocessing runs on completed segments only. A streaming segment renders keys as plain text until its citations arrive, which avoids chips flickering in and out mid-stream.

## Context pills on lead and candidate pages

02 put the pill on assessment pages only, because nothing could answer about a lead or a person. 04's `get_lead` and this PR's `get_candidate` now can, so both pages mount 02's `CopilotContextPill`, unchanged. The lead page's pill also makes 04's actions one click away ("Move them to Onsite").

| Page | Mounted in | `focus` | `subjectLabel` |
|---|---|---|---|
| `leads/[leadId]` | `lead-detail-panel.tsx`, after its `loadLeadDetail` read | `[L:<leadId>, P:<candidateProfileId>]` | the candidate's name |
| `candidates/[candidateProfileId]` | `candidate-person-panel.tsx`, after its `loadCandidatePerson` read | `[P:<candidateProfileId>]` | the person's name |

- **The panels mount it, not the pages.** The panels already hold the loaded record, so the label costs no extra query. On a miss the panels `notFound()` before rendering, so a pill never links to a foreign id. (Even if it did, `resolveCopilotFocus` would drop that id.)
- **A lead pins both.** "Ask about Priya on Backend" is really about the person *in* that role. Pinning `P:` too lets the model reach `get_candidate` without a lookup. The chips show both, and the recruiter can remove either.
- **Focus starters.** 03 shipped `COPILOT_FOCUS_STARTERS` with only `Assessment` filled. This PR fills `Candidate` ("Summarise their evidence", "Which roles are they in?"), fills 04's empty `Lead` entry ("Where are they stuck, and since when?", "Summarise the notes on them"), and fills `Role` once its tools can answer.
- **Placement.** Neither page has any fixed-position UI today, so the bottom-center spot is free.

## Domain starter cards

These moved here from 03, because no org-level starter can be answered before these tools exist. They slot into 03's greeting empty state (`copilot-empty-state.tsx`), under the centered composer, and show only when nothing is pinned. When a chip is pinned, 03's focus starters show instead.

```text
            Good afternoon, {firstName}
   Ask anything about your roles, candidates and assessments.
   ╭──────────────────── composer ─────────────────────╮
   ┌ ▦ Pipeline ─────────┐ ┌ ⟨⟩ Assessments ────┐ ┌ ⚇ People ─────────┐
   │ Which leads have    │ │ Who submitted this │ │ Summarise Priya's │
   │ stalled 7+ days?    │ │ week, not reviewed?│ │ evidence          │
   └─────────────────────┘ └────────────────────┘ └───────────────────┘
```

- **Enum and constant.** `CopilotStarterKind` (`src/lib/enums/copilot.ts`) is `Pipeline | Assessments | People`. `COPILOT_STARTER_GROUPS` (`src/lib/constants/copilot.ts`) is a readonly array of `{ kind: CopilotStarterKind, questions: readonly string[] }`.
- **Cards.** Each kind maps to a Phosphor icon and a label through a `Record<CopilotStarterKind, …>` in the component. Each card shows its group's first question. On `sm` and up, a small "More" expands the card to its full list.
- **Clicking sends.** A question is sent, not just placed in the composer, because a starter is a finished question. This reuses 03's `onPickStarter`, the same path the focus starters take.
- **Questions.** Every question must be answerable by the tools 04 and this PR ship:
  - **Pipeline:** "Which leads have been stuck in a stage for over a week?", "Which roles have nobody past Screening?"
  - **Assessments:** "Who submitted this week and hasn't been reviewed?", "Which assessments are overdue?"
  - **People:** "Summarise {most recent candidate}'s evidence", filled in on the server from the newest lead and skipped when there is none; "Compare the last two submissions for {role}".

## Files added / changed

| Path | Change |
|---|---|
| `src/server/services/copilot/build-workspace-tools.ts` | the remaining reads (04 created it) |
| `src/server/services/copilot/compare-copilot-subjects.ts` | **new** |
| `src/server/services/copilot/define-copilot-tool.ts` | **new** |
| `src/server/services/copilot/{build-copilot-tools,build-assessment-tools,helpers,run-copilot-turn,search-copilot-entities}.ts` | wire workspace tools, collector and policy; qualified evidence keys; `cite` on every assessment, workspace and proposal tool |
| `src/server/services/assessments/list-organization-assessments.ts` | optional `updatedSince`, `needsHumanReview` filters |
| `src/lib/enums/copilot.ts` | `CopilotStarterKind`, `CopilotCompareKind`, `CopilotCompareField`, `CopilotCompareUnit`, `CopilotCitationKind`, `CopilotEvidenceKind`; new `CopilotToolName` values |
| `src/lib/constants/copilot.ts` | `COPILOT_POLICY_PROMPT_RULES`, `COPILOT_POLICY_TOOLS`, `COPILOT_COMPARE_FIELDS`, `COPILOT_COMPARE_MAX_SUBJECTS`, `COPILOT_RESUME_MAX_CHARS`, `COPILOT_STARTER_GROUPS`, the new `COPILOT_FOCUS_STARTERS` entries, and `COPILOT_TOOL_ENTITY_ARG` entries for the new tools |
| `src/lib/types/copilot.ts` | row projections, `CopilotComparison`, `CopilotCitation`, `CopilotCitationCollector` |
| `src/lib/schemas.ts` | the new tool inputs, `copilotCitationSchema`, `citations` on the text payload and the frames |
| `src/lib/helpers/copilot/{extract-copilot-citation-keys,resolve-copilot-citation-href,is-internal-org-href}.ts` | **new**, pure |
| `src/lib/helpers/copilot/build-copilot-messages.ts` | policy rules from the `Record`; the citation rule |
| `src/lib/helpers/copilot/reduce-copilot.ts` | attach citations |
| `src/shared-components/markdown-content.tsx` | optional `components` passthrough |
| `src/app/org/[orgSlug]/leads/[leadId]/components/lead-detail-panel.tsx` | mounts `CopilotContextPill` (`L:` + `P:`) |
| `src/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-person-panel.tsx` | mounts `CopilotContextPill` (`P:`) |
| `src/app/org/[orgSlug]/copilot/components/{copilot-message,copilot-sources}.tsx` | chips, sources row, safe `a` |
| `src/app/org/[orgSlug]/copilot/components/copilot-empty-state.tsx` | domain starter cards when nothing is pinned |
| `tests/unit/copilot/*` | see Verification |

## Key decisions

- **Projections, not raw service output.** Service types are shaped for pages, with menus, member lists and form data. Sending them to the model wastes tokens and risks leaking fields no one decided to expose.
- **`compare` is a tool, not a prompt pattern.** A typed field list is the only way "facts only" survives a determined prompt. It also gives 09 a structured payload.
- **The citation collector is per turn and server-built.** The client never trusts a key the server didn't see come out of a tool in the same turn.
- **Unsafe links become plain text, not a warning link.** An interstitial is still a click away from a phishing page, and the copilot has no reason to link off-site.

## Rejected alternatives

- **Letting the model assemble comparisons from several reads.** The model can do it, but nothing then stops it adding "Priya is clearly stronger".
- **A `remark` plugin for chips.** It is cleaner in theory, but it needs a custom mdast node type, and a string preprocess over completed text is simpler and fully tested.
- **Opening citation links in a new tab.** Recruiters move between the copilot and the record, and History brings them back to the thread. A same-tab link keeps the back button meaningful.

## Verification

- `bun run check` passes.
- Unit:
  - `extract-copilot-citation-keys`: all key shapes, nested brackets, keys inside code spans (ignored), duplicates.
  - `is-internal-org-href` accepts `/org/acme/roles/x`. It rejects:
    - other orgs' paths;
    - `https://evil.example`, `//evil.example`, `/\evil.example`;
    - `javascript:` hrefs;
    - `/org/acme` followed by an encoded `..`.
  - `resolve-copilot-citation-href`: every kind, including the evidence `?section=`.
  - `compare-copilot-subjects` (stubbed database):
    - input order is kept;
    - a subject without disclosure gives `null` cells with a note;
    - a foreign id gives `isError`;
    - no field outside `COPILOT_COMPARE_FIELDS[kind]` is accepted.
  - Each workspace tool with a foreign id returns `isError`, not a throw.
  - Reducer: citations attach to the right segment.
- By hand:
  - "Which leads have stalled more than 7 days?" returns a list whose names are chips, and clicking one opens the lead.
  - "Compare Priya and Marcus on their take-homes" returns a table in that order with the footnote and no verdict.
  - "Who's better?" returns facts and hands the choice back.
  - The lead page's "Ask Copilot about {name}" opens `/copilot?focus=L:…,P:…` with two chips. The candidate page's pill opens with one. Each shows its kind's focus starters.
  - Seed a commit message containing `[see docs](https://evil.example)` and ask about it: the answer shows "see docs (link removed)" with no anchor.

## Open questions

- README open questions "Are model-derived judgements facts?", "Where the ranking policy lives" and "Large orgs".
- **Exact-event deep links.** The assessment page opens sections, not individual events. Should the side sheets gain `?event=<id>` highlighting so `E:` chips land on the row?
