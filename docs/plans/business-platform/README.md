# Business Platform

Design docs for the business side of `recruit-me`: a workspace where a startup keeps its candidate leads, records the calls it holds, mirrors the email its members exchange with candidates, and runs take-home projects whose repositories the platform provisions and watches.

This series graduates two entries from `docs/ideas/`: [`02-hiring-pipeline.md`](../../ideas/02-hiring-pipeline.md) (the container) and [`01-platform-assessments.md`](../../ideas/01-platform-assessments.md) (the stage that slots into it). Both are kept as origin records; the *why* lives there and the *how* lives here.

These are design documents. No application code ships with them. Each numbered file describes one future PR, follows the shape of `docs/plans/search-pipeline/`, and ends with the questions still open. **The whole series was written against a set of explicit assumptions listed at the bottom of this file. Each one is cheap to change before its PR starts and expensive after.**

---

## The core idea

> **The platform already witnesses candidates from the outside. An assessment is the only work it witnesses from the first commit — and a pipeline is the reason a company is on the platform to set one.**

Four product surfaces, in the order they ship:

1. **Workspace and leads.** A business entity, membership, and a lightweight CRM: pipelines with company-defined stages, leads that are candidates already on the platform, notes, and a timeline. This is where the search results a recruiter already sees become something they can act on.
2. **Calls.** A record of every conversation with a lead — the meeting link the company uses, who attended, what happened, and what was decided. Companies bring their own links; the platform does not run video.
3. **Take-home projects.** A company defines a coding project, the platform creates a repository from it, invites the candidate, and watches the work through a GitHub App: commits, pull requests, reviews, and CI. The company sees milestone state, code-shape metrics, and, later, a cited model review of each pull request.
4. **Correspondence.** A member connects their own Gmail, read-only, and the email they already exchange with a candidate is mirrored as threads and messages against the lead. The platform never sends. The record stops living in one person's mailbox and leaving with them.

Everything else in the series exists to make those four defensible: a separate GitHub App, webhook ingestion that survives missed deliveries, a mailbox grant that is per member and revocable, visibility rules the candidate agrees to before starting, and scores that cite what they were computed from.

---

## Data flow

```text
WORKSPACE (per organization)

  create workspace ──► organization + member ──► invite teammates
        │
        ▼
  search ──► shortlist ──► lead ──► stage transitions ──► notes / calls / assessments
                                        (company-defined)

ASSESSMENT (per lead, once)

  brief + rubric ──► assessment (invited) ──► candidate accepts ──► repository provisioned
   (company)                                   (sees visibility        (GitHub App,
                                                disclosure first)       template or blank)
        │
        ▼
  GitHub webhooks ──► delivery log ──► Inngest ──► commits / PRs / reviews / checks
   (Hono :4000)        (Postgres)                    (upserts, watermark reconcile)
        │
        ├──► metrics ─────────────────────────────► business dashboard (milestones + code shape)
        │
        └──► PR opened / submitted ──► model review ──► cited rubric scores (advisory)
                                        (OpenRouter)

CORRESPONDENCE (per member, read-only)

  member connects Gmail ──► member_mailbox_connection      one scope: gmail.readonly
        │                    (sealed refresh token)
        ▼
  cron every 5 min ──► users.history.list ──► headers only ──► address in lead_email_address?
   (Inngest)                                                     │            │
                                                                 no          yes
                                                                 │            │
                                                              discard    messages.get full
                                                                              │
                                                                              ▼
                                                        email_thread + email_message
                                                        (deduplicated across members)
                                                                              │
                                                        ┌─────────────────────┴──────────┐
                                                  exactly one lead?              zero or several
                                                        │                              │
                                                    attached                   unmatched queue
```

The webhook path is deliberately two-hop. The Hono route verifies the signature, writes the raw delivery to Postgres, and returns `202`. Everything after that is a durable Inngest run keyed on the delivery id, so a redelivery is a no-op and a missed delivery is caught by the hourly reconcile. The same shape carries Cal.com bookings in `10`; the delivery table is discriminated by provider, not owned by GitHub. The Gmail path in `11`–`13` deliberately does **not** use that ingress: it polls on a cron, because Google pushes through Pub/Sub with an OIDC bearer token rather than a signed POST, and verifying that is a different kind of check rather than a different header name. `12` designs the push upgrade and prices the change to `04`'s ingress honestly.

---

## Product-defining constraints

Carried over from [`01-platform-assessments.md`](../../ideas/01-platform-assessments.md) and restated here because every downstream doc depends on them.

### 1. The candidate is told exactly what the company sees, before they accept

> **Nothing about an assessment is reported to the company that the candidate was not shown in plain words on the acceptance screen.**

The disclosure is a versioned constant (`ASSESSMENT_VISIBILITY_DISCLOSURE` in `src/lib/constants/assessments.ts`), the accepted version is stored on the assessment row, and the business dashboard renders only what that version permits. Changing what the company sees is a new disclosure version that applies to assessments accepted after it, never retroactively.

The default policy in this series: the company sees **milestones** (invited, accepted, started, submitted), **pull-request-level facts** (title, size, files, commits, CI result, review state, opened and merged dates), and **aggregate code shape** (counts, sizes, distributions). It does not see per-commit timestamps, a live activity feed, or any time-of-day or day-of-week signal. See `07-assessment-activity-and-metrics.md` and the open question below — this is the one assumption most likely to be revised.

### 2. A score is advisory input to a human, never a decision

> **Every model score cites the diff hunks it was computed from, or it is not stored.**

Two visibly different tiers: **deterministic** (CI checks, sizes, counts — reproducible and free) and **model judgement** (rubric criteria scored over a diff, each cited to real hunks, validated in code before the row is written). Human reviewers score the same rubric; the two columns sit side by side and the human one is the one that moves a lead. Employment screening tools are regulated (NYC Local Law 144, the EU AI Act's high-risk class); advisory, cited, and human-in-the-loop is both the better product and the safer posture.

### 3. A separate GitHub App, never a scope bump on the sign-in app

> **Repository creation is a narrowly-permissioned GitHub App installed by the company. The candidate's OAuth token is never used for anything in this series.**

`02-github-ingestion.md` records that scope changes on the sign-in app are close to a one-way door. The candidate's existing GitHub link is used for exactly one thing here: knowing their login so the repository can invite it.

### 4. Absence is neutral

A lead with no assessment, a candidate with no calls, an assessment with no model review — none of these rank, sort, or colour anything against the person. The same asymmetry as `Unsupported` in the search pipeline.

### 5. Assume AI assistance

The rubric measures judgement — how the brief's ambiguity was handled, whether tests test the right thing, whether the PR description explains the trade-offs — not whether a model could have typed the code. The brief editor says so to the company, and the acceptance screen says so to the candidate.

---

## Decision log

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Business entity | Better Auth `organization` plugin (`organization`, `member`, `invitation` tables) | Hand-rolled `organization` + `organization_member` | Invitations, role checks, and client hooks come with the pinned `better-auth@1.4.22` at no new dependency. The plugin owns the table shape; our services still enforce membership themselves because they are framework-agnostic. See `01-organizations.md`. |
| User roles | None. Membership *is* the role | A `role` column on `user` | Every user keeps a candidate profile (the signup hook is untouched). A user who belongs to a workspace additionally sees it. One person can be both, which is exactly the founder-who-also-codes case. |
| Business routes | `/org/[orgSlug]/…`, slug in the URL | Active-organization-in-session with unslugged `/business/…` routes | A pipeline board must be pasteable into Slack, and the search-pipeline precedent is that state a colleague needs lives in the URL. |
| Recruiter search | Moves under the workspace, gated on membership | Stays at `/dashboard/search` for every signed-in user | Search is the top of the pipeline; shortlist needs to know which workspace it is shortlisting into. The candidate dashboard loses the tab. Flagged below. |
| Leads | Platform candidates only in v1 | Free-text leads from email and LinkedIn | Keeps this a feature over existing data rather than an ingestion problem. Recorded in `docs/ideas/02` as the obvious next step. `12` mirrors email *onto* an existing lead and never creates one from an address. |
| Calls | Manual record in `03`; optional Cal.com booking ingestion in `10` | Building a scheduler; any video integration; a deployment-wide calendar dependency | The record is the product. Cal.com is a read-only source of *when* — the platform never hosts, dials, or drives a calendar. Manual entry stays the fallback and is the only path a workspace without Cal.com ever sees. |
| Repository owner | The company's own GitHub account or org, where it installs the App | A platform-owned GitHub organization | "Configured by the startup itself" was the brief. Company ownership means their reviewers already have access and code custody is theirs. The schema keys on `installationId`, so a platform-owned installation is a policy change, not a schema change. Flagged below. |
| Webhook ingress | Hono route → provider-discriminated `webhook_delivery` row → Inngest event carrying the delivery id | Hono route → Inngest event carrying the full payload; a delivery table per provider | Push payloads are large and Inngest caps event size. A logged delivery is idempotent on the provider's delivery id, auditable, and replayable from the database. One table means the recovery cron, the purge, and the replay runbook are written once. |
| Commit ingestion | Reconcile from GitHub history on every push (watermarked GraphQL, installation token) | Parse the commits array off the `push` payload | The payload carries no per-commit stats and at most twenty commits. Reconciling reuses the existing GraphQL client and query builder, and the same path catches missed deliveries. |
| Deterministic checks | Read GitHub check runs the repository's own CI produces | Run candidate code in a platform sandbox | Running untrusted code is its own project. A template repository ships its workflow; the platform reads the result. |
| GitHub REST access | Hand-rolled `fetch` wrapper reusing the existing `Github*Error` classes | `@octokit/rest` + `@octokit/auth-app` | About ten endpoints are needed. Adding packages needs the user's say-so; the wrapper is small and the error mapping already exists. Reversible — see `04-github-app-and-webhooks.md`. |
| Model review scope | Rubric scores over a PR diff, cited to hunks, stored as advisory | A single quality number per PR | Constraint 2. A number without provenance launders a guess as a measurement. |
| Correspondence | A read-only mirror of Gmail threads, stored against the workspace and attached to a lead | Sending, drafting, or replying from the platform; a shared team inbox | Reading a mailbox someone already owns is a different category of dependency from sending mail as the workspace. `gmail.readonly` is the only scope requested, and the scope list is the enforcement mechanism. See `11`. |
| Mailbox scope | Per member, their own Google account, opt-in, revocable from Google's own settings | A Workspace service account with domain-wide delegation; one shared workspace mailbox | Nobody can consent on someone else's behalf. Delegation is Workspace-only and takes the member out of the loop. Threads are still stored against the organization and deduplicated across members. |
| Mailbox polling | A five-minute cron over `users.history.list`, one Inngest function per connection | Pub/Sub push in v1 | Push needs a GCP topic, an OIDC-verified ingress, and `jose`. Polling needs none of them and costs two quota units per idle mailbox. `12` designs push as two nullable columns and a route, and keeps the cron either way, because a silently expired watch is exactly what a poll catches. |

---

## Schema overview

New tables, by PR. Every id follows the `candidate_profile` precedent (`text` + `$defaultFn(crypto.randomUUID)`), every table our services write gets `$onUpdate` on `updatedAt`, and every DB enum is declared twice (`pgEnum` in `schema.ts`, TS enum in `src/lib/enums/<domain>.ts`).

| PR | Tables | Enums |
|---|---|---|
| 01 | `organization`, `member`, `invitation` (Better Auth shapes); `session.activeOrganizationId` | `OrganizationRole` (TS mirror only — the plugin writes `text`) |
| 02 | `pipeline`, `pipeline_stage`, `lead`, `lead_stage_transition`, `lead_note` | `pipeline_status`, `pipeline_stage_kind`, `lead_status`, `lead_source` |
| 03 | `organization_call_link`, `call`, `call_participant` | `call_kind`, `call_status`, `call_link_kind` |
| 04 | `github_app_installation`, `webhook_delivery` | `github_installation_status`, `webhook_provider`, `webhook_delivery_status` |
| 05 | `assessment_brief`, `assessment_rubric_criterion` | `assessment_brief_status` |
| 06 | `assessment`, `assessment_repository` | `assessment_status`, `assessment_repository_status` |
| 07 | `assessment_commit`, `assessment_pull_request`, `assessment_pull_request_review`, `assessment_check_run`, `assessment_human_review` | `pull_request_state`, `pull_request_review_state`, `check_run_conclusion` |
| 08 | `assessment_model_review`, `assessment_model_review_score` | `llm_call_stage` gains `assessment_pr_review` |
| 09 | — | — |
| 10 | `organization_integration`, `call_booking_invite`, `cal_unmatched_booking`; nullable columns on `call` | `integration_provider`, `integration_status`, `call_booking_source`, `call_booking_invite_status`, `cal_unmatched_reason`; `call_status` gains `rescheduled` |
| 11 | `member_mailbox_connection` | `mailbox_provider`, `mailbox_connection_status` |
| 12 | `lead_email_address`, `email_thread`, `email_message`, `email_message_source`, `email_thread_lead`, `email_thread_suppression` | `lead_email_address_source`, `email_message_direction`, `email_thread_match_state`, `email_unmatched_reason`, `email_match_source` |
| 13 | — | `LeadTimelineEntryKind` gains `email_thread` (TS-only; the union is not DB-backed) |

Cascade rules worth stating once: everything under an organization cascades from `organization`; everything about a candidate cascades from `candidate_profile`. A candidate who deletes their account takes their leads, calls, assessment rows, and mirrored email threads with them. The repository in the company's GitHub account is the company's, and is untouched. So is the member's own Gmail mailbox: **the cascade is a copy-deletion guarantee, not an erasure guarantee**, and no copy in `11`–`13` may imply otherwise.

---

## PR index

| # | Doc | Goal | Depends on |
|---|---|---|---|
| 01 | [`01-organizations.md`](./01-organizations.md) | Business entity, membership, invitations, the `/org/[slug]` shell, search relocated | — |
| 02 | [`02-pipelines-and-leads.md`](./02-pipelines-and-leads.md) | Pipelines, company-defined stages, leads from search, notes, timeline, board | 01 |
| 03 | [`03-calls.md`](./03-calls.md) | Saved meeting links, call records against a lead, candidate-side schedule | 02 |
| 04 | [`04-github-app-and-webhooks.md`](./04-github-app-and-webhooks.md) | GitHub App, installation flow, signed webhook ingress, installation tokens | 01 |
| 05 | [`05-assessment-briefs.md`](./05-assessment-briefs.md) | Company-authored project briefs, rubric criteria, template repositories | 01, 04 |
| 06 | [`06-assessment-lifecycle.md`](./06-assessment-lifecycle.md) | Invite, disclosure and accept, repository provisioning, submit, expire | 02, 05 |
| 07 | [`07-assessment-activity-and-metrics.md`](./07-assessment-activity-and-metrics.md) | Commit, PR, review, and check ingestion; metrics; business and candidate views; human rubric review | 06 |
| 08 | [`08-pull-request-model-review.md`](./08-pull-request-model-review.md) | Cited, advisory rubric review of each PR by a model | 07 |
| 09 | [`09-operations.md`](./09-operations.md) | Reconcile and expiry crons, delivery retention, rate limits, deletion semantics, runbooks | 07 |
| 10 | [`10-cal-com-scheduling.md`](./10-cal-com-scheduling.md) | Cal.com as the default booking source when connected: per-workspace credentials, booking webhooks, automatic call rows; `03`'s manual path untouched | 03, 04 |
| 11 | [`11-google-mailbox-connection.md`](./11-google-mailbox-connection.md) | A member connects their own Gmail read-only: an independent OAuth client, one scope, a sealed refresh token, revocation | 01 |
| 12 | [`12-mailbox-sync-and-correspondence.md`](./12-mailbox-sync-and-correspondence.md) | Cron sync over Gmail history, thread and message ingestion deduplicated across members, matching against a member-written address book, an unmatched queue | 02, 11 |
| 13 | [`13-lead-correspondence.md`](./13-lead-correspondence.md) | Threads on the lead timeline, the thread reader, the workspace correspondence page, retention and deletion | 12 |

01 → 02 → 03 is the CRM track. 01 → 04 → 05 → 06 → 07 is the assessment track; 04 and 02 can run in parallel once 01 lands, and 03 is independent of everything after 02. 08 and 09 are independent of each other. 10 is the only join between the two tracks: it needs the call record from 03 and the shared webhook ingress from 04, and it is the first PR in the series to take a third-party vendor dependency. Nothing depends on 10 — a deployment that never connects Cal.com behaves exactly as 03 shipped it.

01 → 11 → 12 → 13 is the correspondence track. It touches the CRM track at exactly one point (12 attaches a thread to an 02 lead and 13 puts it on that lead's timeline), it shares no ingress with 04 or 10, it is optional per *member* rather than per workspace, and nothing depends on 13. 11 borrows one file from 10 — the AES-256-GCM helper — and if 11 lands first it brings that file and 10 becomes its second caller. 09 and 13 are the only two docs in the series that ship no tables.

---

## Glossary

| Term | Meaning |
|---|---|
| **Workspace** | The user-facing word for an `organization` row. A startup has one. |
| **Member** | A user who belongs to a workspace, with a role of `owner`, `admin`, or `member`. |
| **Pipeline** | One hiring process — usually one open role — with ordered, company-defined stages. |
| **Stage** | A column on the board. Has a `kind` so calls and assessments know where they attach. |
| **Lead** | A candidate profile placed in a pipeline by a workspace. Has a current stage and a status. |
| **Brief** | A company-authored take-home project: the prose, the rubric, an optional template repository. |
| **Assessment** | One brief issued to one lead. Owns the provisioned repository and its activity. |
| **Installation** | The company's installation of the platform's GitHub App, which is what lets the platform create repositories in their account. |
| **Delivery** | One inbound webhook POST — from GitHub (`04`) or Cal.com (`10`) — identified by the provider's own delivery id where it has one, and by a hash of the raw body where it does not. Logged before it is processed. |
| **Disclosure** | The versioned text a candidate accepts that says exactly what the company will see. |
| **Model review** | A rubric scored over one PR's diff by a model, every score cited to hunks, labelled advisory. |
| **Mailbox connection** | One member's read-only Google grant for one workspace (`11`). Revocable from Google, from the platform, and automatically when they leave the workspace. |
| **Thread** | One conversation, identified by the RFC 5322 root `Message-ID` rather than by Gmail's per-mailbox thread id, so two members' copies are one row. |
| **Mirror** | A stored copy of mail a member already received. Never a live window: no page load calls Google, and the platform never sends. |
| **Unmatched thread** | A mirrored thread the platform could not attach to exactly one lead. A state on the thread, not a separate table, because it becomes matched the moment a member says so. |

---

## Assumptions this series was written under

Each of these was a judgement call made to keep writing rather than a decision anyone has taken. They are grouped by which doc they change if reversed.

- **Repository ownership** (`04`, `06`): the company installs the App on its own GitHub account or org and repositories are created there. Reversal to a platform-owned org changes the installation flow and who gets invited as a reviewer, not the schema.
- **What the company sees** (`06`, `07`): milestones, PR-level facts including opened and merged dates, and aggregate code shape — but no per-commit timestamps and no activity calendar. Reversal to "show the commit log" is a new disclosure version and a wider dashboard query. Reversal the other way (hide PR dates too) is narrower still. The data is stored in full either way.
- **Search moves under the workspace** (`01`): candidates lose `/dashboard/search`. Reversal is leaving the old route in place and gating only the shortlist action on membership.
- **Leads are platform candidates only** (`02`): no free-text leads. Reversal adds a `lead_contact` table and an "add by email" path.
- **No *outbound* email provider** (`03`, `06`, `07`, `09`): every notification is in-app. An invitation, a scheduled call, an assessment invite, a submission, and a completed review are all visible only when the person next opens the app. Reversal means picking a provider and adding a key; the call sites are enumerated in `09`. **Reading a mailbox is not sending mail, and `11`–`13` do not close this gap** — they request one scope, `gmail.readonly`, and asking for `gmail.send` later would be a re-consent campaign across every connected member.
- **Correspondence is optional, per member, and read-only** (`11`–`13`): two optional environment variables, one Google account per member per workspace, and no path that sends, drafts, or replies. Reversal is deleting the three docs; every lead reads exactly as `02` shipped it.
- **A mirrored thread is workspace-wide, not participant-only** (`13`): a member who was never a To, Cc, or Bcc can read every word. **This is the assumption in the series most worth revisiting.** Reversal is one predicate on `load-email-thread.ts` and one on the workspace list — no schema — and `13` keeps it that cheap on purpose.
- **Attachments are catalogued, never downloaded** (`12`, `13`): name, type, and size are stored; the bytes stay in the member's mailbox. Reversal means a second copy of a résumé under a different deletion path, and unbounded storage.
- **Calendar is optional, per-workspace, and read-only** (`03`, `10`): `03` ships a manual call record with no vendor at all, and that path stays the only one a workspace without Cal.com ever sees. `10` adds Cal.com as a *source of bookings* and never as a scheduler the platform drives. This is not a deployment-wide dependency: no package, and nothing in `01`–`09` that Cal.com's absence breaks. Reversal is deleting `10`; every `call` row it wrote keeps working, because the columns it fills are columns a member could have typed. A *second* calendar vendor is a new provider on `04`'s shared ingress, not a new ingress.
- **Briefs are Markdown stored as text and rendered by GitHub** (`05`): the platform shows the brief as preformatted text. Rendering Markdown in-app needs a package.
- **Submission is a pull request** (`06`): the candidate opens a PR against the default branch and presses Submit on the platform; the platform records which PR. Direct pushes to the default branch still count as work but are not a submission.
- **The candidate keeps read access after submitting** (`06`): write access is downgraded to read so the reviewed artefact is frozen, and the candidate can fork it.
- **Model reviews are visible to the candidate after submission** (`08`): the same reviews the company sees, at the same time. Mirrors the still-open verdict question in `06-claim-verification.md`.

---

## Open questions

Questions that reach across the series. Per-PR questions live in each doc.

- **Is this an ATS?** `docs/ideas/02` asks it and this series answers *no*: it is the pre-ATS layer for a company that does not yet have a process. There is no job board, no application form, no offer letter, no candidate-facing "apply". If that answer changes, `02` grows a `job_posting` table and an inbound path before anything else.

- **Does a candidate learn they are a lead?** In this series they learn when something requires their participation — a call or an assessment — and not before. Silent shortlisting and notes stay invisible to them, and so is correspondence: `13` argues that a candidate who wrote the email already holds it, and that a page telling them how many threads a company keeps would be probe-able. What the mirror changes is audience, not their access. `09-search-ui.md` and `docs/ideas/02` both flag this as a surveillance tension; the decision here is the narrowest one that still lets the CRM function, and it should be revisited alongside the data-retention question in `09`.

- **Who can create a workspace?** Anyone signed in, in this series, because there is no verification story for "is a real company". Cheap to tighten later (an allowlist, a domain check, an invite code); expensive to have been closed from the start.

- **Paid assessments?** Not addressed. The `docs/ideas/01` question stands. Nothing in the schema assumes an answer; a `compensation` column on `assessment` is the entire reversal cost.

- **Do model reviews or human scores ever travel between workspaces?** No. An assessment belongs to one workspace, and nothing here feeds the search pipeline's verdicts or chunks. The seam-2 inversion argued in `docs/ideas/01` — an assessment as natively corroborated claims — is real and is deliberately left for a later series, because it needs the portability and consent answers first.

- **Should the platform ever send?** `11`–`13` read and never write, and the one scope requested is what enforces it. The moment a reply is composed in-app the deliverability, the signature, the thread-safety, and the "who is this actually from" question all arrive at once — and the re-consent across every connected member makes it a one-way door in the same shape as README Constraint 3. The answer here is no, and it should be taken deliberately rather than arrived at by adding one scope.
