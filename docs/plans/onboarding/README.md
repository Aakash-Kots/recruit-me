# Onboarding: plan series

This series gives a new account a first-run experience. Today:

- **Nobody records why someone signed up.** The sign-up form has a candidate/company toggle (`?as=`, `AuthAudience` in `src/lib/enums/auth.ts`). It only chooses the first landing page (`AUTH_AUDIENCE_NEW_USER_ROUTES` in `src/lib/constants/auth.ts`), then the choice is lost. A company user who logs in later with the default callback lands on the candidate profile at `/dashboard`.
- **A new workspace shows everything at once.** The sidebar lists Overview, Roles, Candidates, Assessments, Search, Settings and the Copilot card on day one, when every page is empty. The only guidance is the `GetStartedBox` checklist on Overview (`src/app/org/[orgSlug]/(overview)/components/get-started-box.tsx`).

After this series:

1. A new account sees a full-screen **"What are you here for?"** screen with two choices, **Hiring** and **Taking an assessment**. The answer is saved and decides where the app sends them from then on.
2. For a hiring user setting up a new workspace, the sidebar **grows as setup progresses**. Each item that appears is spotlit with a **react-joyride** popover pointing at the next thing to do.

These are design documents; no application code ships with them. The docs are organised by moving piece, not by PR. The PR split comes later.

## The core idea

> The sidebar is the checklist. An item appears when the page behind it has something in it. When it appears, we point at it once.

Decisions (made by the user on 2026-09-28):

| Decision | Chosen |
|---|---|
| Intent choices | **Hiring** / **Taking an assessment**, nothing else. Everyone still gets a candidate profile. |
| Before an item is earned | **Hidden**, not shown locked. "Skip tour" reveals everything. |
| When Assessments appears | When the **first assessment is sent**. The Assessments page lists sent assessments, so creating one spotlights Publish inside the role instead. |
| Sign-up `?as=` toggle | **Removed.** The intent screen is the only place the question is asked. |
| Tour library | **react-joyride v3** (3.2.0, peer `react 16.8 - 19`). It takes a custom React tooltip component, so the popover is built from shadcn parts. driver.js creates its own popover DOM, which would need CSS overrides. |
| Where tour progress lives | **localStorage**, not Postgres. Tours need to be easy to edit, reorder or scrap without migrations. Only intent and "tour dismissed" are stored in the database. |

## State model

```text
                 Postgres (stable facts)                 derived per request             browser
┌────────────────────────────────────────┐   ┌──────────────────────────────┐   ┌──────────────────────────┐
│ user.primary_intent   hiring|assessment│   │ WorkspaceMilestone set       │   │ onboarding-tour-store    │
│ user.onboarding_tour_dismissed_at      │   │  HasRole                     │   │  (zustand persist)       │
└───────────────────┬────────────────────┘   │  HasDraftAssessment          │   │  { userId, version,      │
                    │                        │  HasPublishedAssessment      │   │    seenSteps[] }         │
                    │                        │  HasSentAssessment           │   └────────────┬─────────────┘
                    │                        └──────────────┬───────────────┘                │
                    ▼                                       ▼                                ▼
          /welcome router + gate            buildWorkspaceNavGroups (server)      resolvePendingTourStep
                                            → which sidebar items render          (client) → which spotlight runs
```

- **Intent** is a fact about the person. It drives routing and is worth a column.
- **Milestones** are facts about the workspace. They are always derived from data, so they stay correct when Copilot or a teammate reaches one.
- **Seen spotlights** are UI state that can be thrown away. They live in the browser, keyed by user id and `TOUR_VERSION`.

## Reveal map (hiring)

| Nav item | Appears when |
|---|---|
| Overview, Settings | always |
| Roles | `HasRole` |
| Search, Copilot card | `HasPublishedAssessment` |
| Candidates, Assessments | `HasSentAssessment` |

A workspace always shows everything when the viewer dismissed the tour or their intent isn't hiring.

## Spotlight sequence

| Step | Fires when | Spotlights |
|---|---|---|
| `CompanyStart` | workspace exists, no role | the checklist's **Create role** button |
| `RolesRevealed` | `HasRole` | **Roles** nav, then the role page's **Add assessment** |
| `AssessmentDraft` | `HasDraftAssessment` | the studio's **Publish** button |
| `SearchRevealed` | `HasPublishedAssessment` | **Search** nav, then the **Copilot** card, then **Settings** if GitHub isn't connected |
| `AssessmentsRevealed` | `HasSentAssessment` | **Assessments** nav, then **Candidates** |
| `CandidateWelcome` | intent is assessment | **Assessments** nav, then **GitHub** nav |

## Docs

| # | Doc | Scope | Depends on |
|---|---|---|---|
| 01 | [Intent screen](01-intent-screen.md) | `primary_intent` column, `/welcome` picker and router, gate, sign-up toggle removal | nothing |
| 02 | [Progressive sidebar](02-progressive-sidebar.md) | milestone service, filtered nav, fresh layout data | 01 (intent, dismissed flag) |
| 03 | [Guided tour](03-guided-tour.md) | react-joyride host and tooltip, step constants, store, skip | 02 (milestones, tour targets) |

## Schema overview

Only 01 changes the schema:

- `user.primary_intent`: pgEnum `user_primary_intent` (`hiring`, `assessment`), nullable.
- `user.onboarding_tour_dismissed_at`: timestamp, nullable.

The user runs `bun run db:generate` and `bun run db:migrate`.

## Open questions

- **Changing intent later.** Should the account menu offer "Switch to hiring / assessments"? It would be a one-field update, but it isn't in scope yet.
- **Candidate sidebar.** v1 doesn't reveal the candidate sidebar progressively; it gets one two-step spotlight. Revisit once email invites (`docs/plans/assessment-invitations/`) land and candidates arrive with no account.
- **Email-invited candidates.** When `assessment-invitations` 04 creates guest accounts from a magic link, that path should set `primary_intent = assessment` so the picker never appears.
