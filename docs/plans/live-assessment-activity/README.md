# Live assessment activity

Plan series for keeping the candidate's in-progress assessment page current as GitHub and Claude Code activity lands, without the candidate reloading.

Docs are organised by moving piece, not by PR. The PR split is a separate step.

## Why

The working screen (`AssessmentWorkScreen`) shows two things that change while the candidate works:

- **GitHub evidence.** The Evidence tab's metric tiles and size distribution, and the commit count on the tab and the Submit footer. Read by `loadCandidateAssessmentDashboard` from the commits, pull requests, check runs and reviews that GitHub webhooks write.
- **Harness capture.** The rail's `OwnHarnessToolCard`: "Connected · N events", or "Waiting for first activity". Read by `loadHarnessActivity` from the `assessment_session_event` rows that Claude Code hooks write.

Both are read once, when the server renders the page. Nothing tells the page that new rows have landed, so the numbers stay frozen until the candidate reloads. The connect flow is the worst case: after the candidate runs the setup one-liner, the "Waiting for the first activity from your harness…" spinner never resolves on its own.

A hard reload is costly mid-attempt:

- It drops the screen capture. The candidate has to go through the resume gate and share their screen again.
- In a timed attempt, prompts sent while nothing records are blocked (`shouldGateUnrecordedPrompt`), so the reload also interrupts their agent until they resume.

## The idea

Re-rendering the page does not have to mean reloading it. `router.refresh()` re-runs the server components and reconciles the result into the live React tree. The recorder lives in `AssessmentRecordingSession`, a client component above every status screen, so it keeps capturing. The page already depends on this: Start and `RefreshAtInstant` both soft-refresh mid-take.

So the data path stays as it is. The missing piece is something that tells the page when to soft-refresh.

```text
 GitHub webhook ──► Inngest apply-* activity ──┐
                                               ├──► publish "assessment X changed"     (01)
 Claude Code hook ──► Hono /api/harness/hooks ─┘              │
                                                              ▼
                                         Redis pub/sub + in-process bus        (02)
                                                              │
                                                              ▼
                       Hono GET /api/assessments/:id/activity/stream (SSE)      (03)
                                                              │  "changed" frame, coalesced
                                                              ▼
 Candidate page ── useLiveAssessmentActivity ──► router.refresh()               (04)
                                                    │
                                                    └─► existing loaders re-run; tiles and
                                                        harness card update; recorder keeps going
```

- **Signal, then re-read.** The stream carries only "something changed" and which kind of source it was. The page re-reads through the loaders it already uses, so the disclosure rules in `buildAssessmentDashboard` stay the single source of what a candidate may see. There are no new client data types, and a missed signal is repaired by the next refresh, because every refresh reads the full current state.
- **Push lives on Hono.** The writers already run there (Inngest is served at `/api/inngest`), and Hono is a long-running Bun server that already holds browser connections open for the copilot and simulation-call sockets. The Next.js app may deploy on Vercel, where a connection held open for an hour-long attempt is a poor fit.
- **Visibility first, push second.** Candidates spend most of an attempt in their editor, with this tab hidden. Refreshing when the tab becomes visible covers most of the problem on its own. Push covers the candidate who watches the page, as in the connect flow. Polling covers the time the stream is down.

## Docs

| Doc | Area |
|---|---|
| [01 — Signal publishing](01-signal-publishing.md) | What counts as a change, the publish function, the exact call sites in the GitHub and harness write paths, and the failure rules that keep ingest unaffected |
| [02 — Signal bus](02-signal-bus.md) | Redis pub/sub with one subscriber connection per Hono process, per-assessment fan-out, and the in-process fallback for local dev without Redis |
| [03 — Activity stream](03-activity-stream.md) | The Hono SSE route, the signed stream token and its mint action, coalescing, heartbeats, and teardown so nothing leaks when a tab goes away |
| [04 — Live refresh client](04-live-refresh-client.md) | The hook and component on the candidate page: visibility, stream, poll fallback, refresh throttling, and why the recorder and in-progress UI state survive |
| [05 — Validation](05-validation.md) | Unit tests, the manual pass with a recorded attempt, and the load assumptions |

Where a doc and this README disagree, the doc wins.

## Out of scope

- **Workbench attempts.** The E2B workbench is deprioritised. Its candidates get this for free, because the component mounts for any in-progress code attempt, but nothing here is designed or tested for it.
- **Streaming the numbers themselves.** See the decisions table.
- **The recruiter's view.** The same bus could power a live org-side assessment page later, with a workspace-scoped token instead of a candidate one. Not designed here.

## Decisions

| Decision | Status |
|---|---|
| The stream carries a change signal only; the page re-reads through the existing loaders via `router.refresh()` | Proposed |
| The stream is hosted on Hono, not a Next.js route handler | Proposed |
| Redis pub/sub is the cross-process bus; Postgres `LISTEN/NOTIFY` and Supabase Realtime are not used | Proposed (see 02) |
| Publishing is fire-and-forget and can never fail or slow an ingest | Proposed |
| The page refreshes when the tab becomes visible, and holds no stream while hidden | Proposed |
| When the stream is down, a visible page polls every 10s; when it is up, a 60s safety refresh still runs, because publishing is best-effort | Proposed |
| No schema change, no migration, no new env var | Proposed |

## Open questions

1. **Status changes.** Should a submission, or an Inngest collection at time-up, also publish? It would flip the candidate's screen to the receipt at once, instead of relying on `RefreshAtInstant`'s timer. The recommendation is yes, on the same channel with a third source kind, but it can follow later.
2. **Latency target.** Server-side coalescing at 2s, plus one refresh round trip, puts a change on screen in about 2–3s. Is that fast enough, or should the window be shorter during the connect flow?
3. **Multiple Hono instances.** If production runs more than one, Redis is required for push. Is Redis provisioned in every deployed environment? Without it, each instance only sees its own writes. A candidate whose stream lands on a different instance from the writer would see changes only on the 60s safety refresh.
