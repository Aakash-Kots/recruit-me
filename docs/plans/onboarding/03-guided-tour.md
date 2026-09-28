# 03 — Guided tour

## Goal

When a sidebar item appears (02), or a setup step needs doing, a react-joyride popover spotlights it once and says what to do next. The tour is a sequence of short, milestone-triggered steps, not one long walkthrough. It's easy to edit, reorder or delete, because nothing about it lives in the database.

## Depends on

- 01: `primaryIntent`, `onboardingTourDismissedAt`.
- 02: `WorkspaceSetupProgress`, `revealedBy` on `AppNavItem`, and the `refreshRouter` fixes that make milestones show up without a reload.

It also reuses:

- `useSidebar` (`src/shadcn-components/sidebar.tsx`), for `isMobile` and `setOpenMobile`
- `PrimaryCtaButton`, shadcn `Card` and `Button`
- `useOptimisticAction` (`src/hooks/use-optimistic-action.ts`), for "Skip tour"
- zustand `persist`; this is the first persisted store in `src/stores/`

---

## 1. Library

`bun add react-joyride` (v3.2.0; peer `react 16.8 - 19`; SSR-safe). The v3 API it uses:

- the named export `Joyride`
- controlled `run` + `stepIndex` with `continuous`
- `onEvent`, with `EVENTS` / `ACTIONS` / `STATUS`
- `tooltipComponent`, which receives `TooltipRenderProps` (`primaryProps`, `backProps`, `skipProps`, `closeProps`, `tooltipProps`, `isLastStep`, `index`, `size`)
- `targetWaitTimeout`, for page targets that mount after navigation
- `skipBeacon`, so a step opens straight to its tooltip without the pulsing beacon

## 2. Where state lives, and why it isn't Postgres

| State | Where | Why |
|---|---|---|
| intent | `user.primary_intent` | a fact about the person; drives routing |
| tour dismissed | `user.onboarding_tour_dismissed_at` | drives what the **server** renders in the sidebar, so it can't be client-only |
| milestones | derived per request (02) | facts about the workspace, correct whoever reached them |
| spotlights seen | **localStorage** | throwaway UI state; tours must change without migrations |

`src/stores/onboarding-tour-store.ts` is a zustand store with `persist`, keyed `recruit-me:onboarding-tour`. It holds `{ userId, version, seenSteps: TourStep[] }` and exposes `markSeen(step)`. On hydration, if the stored `userId` or `version` doesn't match the current one, `seenSteps` resets to `[]`. Unknown step keys are dropped.

**Editing tours later:**
- **Change copy, targets or order:** edit `ONBOARDING_TOUR_STEPS`.
- **Radically change the tour:** bump `TOUR_VERSION` and everyone in progress restarts from their current milestone.
- **Scrap the tour:** delete the host, tooltip, store and constants. The dismissed column can stay, since it still means "show the full sidebar".

Trade-off: someone who switches browsers mid-setup may see one spotlight a second time.

## 3. Step definitions

`TourStep` and `TourTarget` are TS-only enums in `src/lib/enums/onboarding.ts`. `ONBOARDING_TOUR_STEPS: readonly TourStepDefinition[]` in `src/lib/constants/onboarding-tour.ts` is in firing order. `TOUR_VERSION = 1` lives in the same file.

```ts
type TourStepDefinition = {
  step: TourStep;
  audience: UserPrimaryIntent;
  firesWhen: WorkspaceMilestone | null; // null = first visit
  expiresWhen: WorkspaceMilestone | null; // e.g. CompanyStart stops once HasRole
  targets: readonly TourStepTarget[];
};
type TourStepTarget = {
  target: TourTarget;
  placement: TourPlacement;   // enum mirroring joyride placements used here
  title: string;
  body: string;
  onlyIf?: TourCondition;     // e.g. GithubNotConnected
};
```

| Step | Fires when | Targets, in order |
|---|---|---|
| `CompanyStart` | hiring, no `HasRole` | `SetupCreateRole`: "Start with a role. Every assessment belongs to one." |
| `RolesRevealed` | `HasRole` | `NavRoles`: "Your roles live here." then `RoleAddAssessment`: "Add the assessment candidates for this role will take." |
| `AssessmentDraft` | `HasDraftAssessment` | `StudioPublish`: "It's a draft. Publish it so you can send it." |
| `SearchRevealed` | `HasPublishedAssessment` | `NavSearch`: "Find candidates and send it to them." then `CopilotCard`: "Or ask Copilot to do it." then `NavSettings` (only if GitHub isn't connected): "Connect GitHub first. Sending needs it." |
| `AssessmentsRevealed` | `HasSentAssessment` | `NavAssessments`: "Track every assessment you've sent." then `NavCandidates`: "Everyone you've sent one to." |
| `CandidateWelcome` | assessment intent, first visit | `NavAssessments`: "Invites from companies arrive here." then `NavGithub`: "Connect GitHub. You'll need it to accept." |

## 4. Resolver

`src/lib/helpers/onboarding/resolve-pending-tour-step.ts` is pure and unit tested. It takes `{ intent, dismissed, isOwner, milestones, seenSteps }` and returns the first `TourStepDefinition` in order that is:

- for the viewer's intent,
- not dismissed,
- not seen,
- and whose `firesWhen` is met.

Hiring steps also need `isOwner`, so teammates who join an empty workspace are never spotlit. Their sidebar still grows, because that part is data-driven. A step whose milestone has since been passed still fires once, so each item gets its moment in order even after a skipped reload.

## 5. Host

`src/shared-components/onboarding-tour-host.tsx` (`"use client"`) is rendered by `AppShell` inside `SidebarProvider` for both contexts. Its props are a discriminated union on `context`. The workspace branch gets `{ intent, dismissed, isOwner, milestones, isGithubConnected }` from the layout; the candidate branch gets `{ intent, dismissed }`.

1. Read `seenSteps` from the store, but only after hydration, to avoid an SSR mismatch. Then resolve the pending step.
2. Map its targets to joyride steps (`target: [data-tour="<id>"]`, `skipBeacon: true`), dropping targets whose `onlyIf` fails.
3. Keep the global targets (nav items, Copilot card), which are always mounted. A page target is kept only when the current page is where it lives. Use `targetWaitTimeout` so a page target that mounts just after navigation is still found, and let joyride skip any it can't find.
4. On mobile, call `setOpenMobile(true)` before a nav target and close the sheet when the step ends.
5. `onEvent`: on tour finish, or a close or skip action, call `markSeen(step)` and stop.
6. `Skip tour` is the tooltip's skip button. It calls `dismissOnboardingTour` through `useOptimisticAction` (`refreshRouter: true`), so the popover closes at once and the refresh brings back the full sidebar.

It fires on its own, with no event bus. For example, the role form's action refreshes the router (02 §5), the layout re-renders with `HasRole`, and the host resolves `RolesRevealed` and runs it on the role page it navigated to.

## 6. Tooltip

`src/shared-components/onboarding-tour-tooltip.tsx` is the `tooltipComponent`. It is a shadcn `Card` using semantic tokens only, 320px wide, with:
- a small "Step {index + 1} of {size}" label when `size > 1`
- the title and body
- a footer with a ghost "Skip tour" button (`skipProps`) and a `PrimaryCtaButton` showing "Next", or "Got it" on the last step (`primaryProps`)

Spread joyride's `tooltipProps` on the root so focus trapping and ARIA work. The overlay and spotlight colours come from CSS vars, e.g. `--background` at 60% opacity, never raw palette values.

## 7. Targets

- `app-sidebar.tsx` renders `data-tour={item.tourId}` on each nav `SidebarMenuButton`, and `data-tour="copilot-card"` on `CopilotSidebarCard`.
- `AppNavItem` gains `tourId?: TourTarget` in `src/lib/types/app-shell.ts`. 02 left it out because nothing read it yet.
- `buildWorkspaceNavGroups` and `CANDIDATE_NAV_GROUPS` set `tourId` on Roles, Candidates, Assessments, Search, Settings and GitHub.
- Page targets:
  - the Create role action in `get-started-box.tsx` (`StepAction`)
  - the Add assessment button in `roles/[roleId]/components/role-panel.tsx`
  - the Publish button in `role-assessment-studio.tsx`

## 8. Dismiss action

`dismissOnboardingTour` lives in `src/app/org/[orgSlug]/actions.ts`, or a shared onboarding actions file if the candidate side needs it too. It is a `createAuthenticatedAction` with no input and `refreshRouter: true`, and calls `dismissOnboardingTour({ userId })` in `src/server/services/onboarding/`, which sets `onboardingTourDismissedAt` if null.

Add a "Restart tour" item to the account menu. It clears the dismissed column and the local store, which is useful for QA and for someone who skipped too early.

## Tests

`resolvePendingTourStep`:
- ordering
- an owner-only hiring step
- a dismissed tour returns null
- seen steps are skipped
- the candidate path
- an assessment-intent user never gets hiring steps

Store hydration resets on a version or user mismatch and drops unknown keys (plain unit test of the merge function).

## QA

1. A fresh hiring owner lands on Overview, and the Create role button is spotlit.
2. Create a role. On the role page, Roles is spotlit, then Add assessment.
3. Create an assessment. In the studio, Publish is spotlit.
4. Publish. Search, then the Copilot card, then Settings if GitHub isn't connected, are spotlit.
5. Send from Search. Assessments, then Candidates, are spotlit, and nothing fires again.
6. Skip tour at step 2: the popover closes, the full sidebar appears, and nothing fires after a reload.
7. A teammate joins by link: their sidebar grows but nothing is spotlit.
8. The assessment intent gets the two-step candidate spotlight once.
9. On mobile, nav steps open the sidebar sheet first.
10. Bump `TOUR_VERSION` locally: in-progress spotlights replay from the current milestone.
