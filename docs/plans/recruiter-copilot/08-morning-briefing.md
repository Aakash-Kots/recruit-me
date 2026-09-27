# 08 — Morning briefing (outline)

> **Outline only.** This is Draft C from the design review. The user chose to do it as a follow-on after v1 (01–06), not now. Flesh it out into a full plan once the copilot has real usage, so the digest's contents come from what recruiters actually ask.

## Idea

Today the copilot's empty state waits for a question. The briefing turns it into a **"needs your attention" digest**: a few deterministic cards computed from the record when the page loads, each with a one-click way to ask the copilot about it.

```text
✦ Good morning, Dana                                  [⟲ History] [+ New chat]

  Needs your attention                                         Updated 08:02
  ┌ ⏸ 4 leads stalled 7+ days ───┐ ┌ ⟨⟩ 3 submissions to review ┐ ┌ ▶ 2 calls today ───────┐
  │ Priya S. · Backend · Onsite  │ │ Marcus L. · Payments  2d   │ │ 11:00 Dana ↔ Priya S.  │
  │ Jon K. · Frontend · Screen   │ │ Ana R. · Ledger       1d   │ │ 15:30 Sam ↔ Jon K.     │
  │ + 2 more                     │ │ + 1 more                   │ │                        │
  │ [Ask Copilot →]              │ │ [Ask Copilot →]            │ │ [Prep me →]            │
  └──────────────────────────────┘ └────────────────────────────┘ └────────────────────────┘
  ╭ Ask Copilot…  type @ to focus a candidate, role or assessment ─────────────── [➤] ╮
```

## Shape

- **Deterministic, not generated.** Each card is a SQL read through the same org services 04's and 05's tools use, so the page loads with no model call, costs nothing, shows the same thing for the same state, and never hallucinates. The copilot is involved only when the recruiter clicks.
- **Cards** are `BriefingCardKind` values, each a `Record` entry with a loader, a title template and a starter prompt:
  - stalled leads (`loadRoleBoard` stage ages; threshold `BRIEFING_STALLED_DAYS`);
  - submissions awaiting a decision (`listOrganizationAssessments` with `status: submitted`);
  - calls today (`listOrganizationCalls`);
  - overdue assessments;
  - invitations expiring within 48h.
- **"Ask Copilot →"** sends the card's starter with its entities pre-pinned as focus refs ([06](06-mentions-and-focus.md)): "These leads have been in stage 7+ days. What's the last thing that happened with each?"
- **"Prep me →"** on a call sends "Prep me for my call with {candidate}", with the candidate and lead pinned.
- **Where it renders.** The empty state of `/copilot`, above the starters from 03. Empty cards are omitted. When nothing needs attention it reads "Nothing needs you right now", and the starters show as today.
- **Facts only.** Cards list, never order by merit. Stalled leads sort by days in stage and submissions by age, both factual.

## Open questions to settle before planning

- **Per user or per org.** Should "needs your attention" filter to the recruiter's own roles or calls? That needs a role-ownership or "my leads" concept the schema may not have.
- **Freshness.** Compute on each page load, or cache per user for N minutes? Large orgs make `loadRoleBoard` across all roles expensive, so it may need a dedicated aggregate query.
- **Email or Slack digest.** The same cards could go out as a morning email through Inngest. That is out of scope for the page, but the card loaders should be reusable for it.
- **Dismissal.** Can a recruiter snooze a card ("I know, they're on holiday")? That is a write, so it needs a small preferences table.

## Depends on

[03](03-focused-canvas-polish.md) (empty state, starters), [04](04-copilot-actions.md) (stage-age computation), [05](05-workspace-tools-and-citations.md) (the `list_assessments` status filter), [06](06-mentions-and-focus.md) (focus refs for "Ask Copilot →").
