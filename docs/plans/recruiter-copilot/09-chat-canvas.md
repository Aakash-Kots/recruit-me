# 09 — Chat + canvas (outline)

> **Outline only.** This is Draft D from the design review. The user chose to do it as a follow-on after v1 (01–06), not now. Plan it in full once 05's `compare` payload and citation chips have been used, so the canvas's artifact types match what recruiters actually pin.

## Idea

Answers scroll away. The canvas gives structured results a place to **stay**. The copilot page splits into the conversation on the left and a resizable canvas on the right, and the recruiter pins artifacts to it: comparison tables, candidate snapshots, a role's pipeline slice. The artifacts persist with the thread and can be refreshed against the live record.

```text
┌─sidebar─┬───────────── conversation ─────────────┬┬──────────── canvas ─────────────────┐
│         │ ✦ Copilot              [⟲] [+]  [▣ Canvas]│ Priya vs Marcus · take-home  [↻][×] │
│         │                                          ││ ┌──────────────┬────────┬────────┐  │
│         │ you: compare them on the take-home        ││ │              │ Priya  │ Marcus │  │
│         │ ✦ ▸ Read 2 assessments · 6 lookups        ││ │ Commits      │ 23     │ 9      │  │
│         │   Here's how they approached it…          ││ │ PR threads   │ 3      │ 0      │  │
│         │   [▣ Pinned to canvas]                    ││ └──────────────┴────────┴────────┘  │
│         │                                          ││ Backend · Onsite pipeline     [↻][×] │
│         │ ╭ Ask a follow-up… ─────────────── [➤] ╮ ││ Screen 4 · Onsite 2 · Offer 1        │
└─────────┴──────────────────────────────────────────┴┴──────────────────────────────────────┘
```

## Shape

- **Layout.** shadcn `resizable` (`src/shadcn-components/resizable.tsx`), inside 02's full-bleed panel. The canvas is collapsed by default and opens on the first pin or with the header's "Canvas" toggle. Below `lg` it becomes a `Sheet`.
- **Artifacts are typed, not rendered Markdown.** `CopilotArtifactKind` values are `Comparison` (05's `CopilotComparison`), `CandidateSnapshot` (the `get_candidate` projection), `PipelineSlice` (the `get_role_pipeline` projection) and `AssessmentSummary`. Each has a native renderer. Pinning happens from a tool card or from an answer's "Pin" action, which pins the turn's primary structured result.
- **Persistence.** A `copilot_artifact` table: `threadId`, `kind` pgEnum, `sourceMessageId`, `input` jsonb (the tool args to re-run), `snapshot` jsonb, `pinnedAt`, and `position`. It is per thread and has the thread's visibility: the author, plus Owners and Admins read-only.
- **Refresh.** "↻" re-runs the artifact's tool with its stored args through the same org-scoped guards, as a server action, not a model call, and replaces the snapshot. A foreign or deleted entity shows "No longer available".
- **The model can read the canvas.** A `get_canvas` tool, or pinned artifacts summarized into the system context, so "add Ana to that comparison" works. The model never writes to the canvas directly; pins are always the recruiter's action. Unlike 04's actions, a pin changes only the recruiter's own view, so it needs no confirm card.
- **Facts only.** Artifacts inherit their tool's constraints. A `Comparison` artifact has no score column, because `CopilotCompareField` has none.

## Open questions to settle before planning

- **Canvas per thread or per user.** Is a canvas a thread's scratchpad, or a recruiter's standing board that outlives threads?
- **Sharing.** Pinned comparisons are the most shareable thing the copilot makes. Do they need a share link, or an export (CSV/PDF through `@react-pdf/renderer`)? Threads are visible only to their author and to Owners and Admins (README constraint 5), so this needs a decision.
- **Editing.** Can a recruiter add a column or a subject to a comparison without asking the model? That is cheap if the artifact stores its tool input.
- **Staleness cues.** Should snapshots show "as of" and auto-refresh when opened, or always stay manual?

## Depends on

[04](04-copilot-actions.md) and [05](05-workspace-tools-and-citations.md) (`compare`, the projections and citations), [03](03-focused-canvas-polish.md) (header and turn actions), and a new migration for `copilot_artifact` (the user runs `db:generate` / `db:migrate`).
