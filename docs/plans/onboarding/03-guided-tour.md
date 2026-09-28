# 03 — Guided tour

## Goal

When a sidebar item appears (02), or a setup step needs doing, a react-joyride popover spotlights it once and says what to do next. The tour is a sequence of short, milestone-triggered steps, not one long walkthrough. It's easy to edit, reorder or delete, because nothing about it lives in the database.

## Depends on

- 01: `primaryIntent`, `onboardingTourDismissedAt`.
- 02: `WorkspaceSetupProgress`, `revealedBy` on `AppNavItem`, and the `refreshRouter` fixes that make milestones show up without a reload.

It also reuses:

- `useSidebar` (`src/shadcn-components/sidebar.tsx`), for `isMobile`
- `PrimaryCtaButton`, shadcn `Card` and `Button`
- zustand `persist`; this is the first persisted store in `src/stores/`

---

## 1. Library

`bun add react-joyride` (v3.2.0; peer `react 16.8 - 19`; SSR-safe). The v3 API it uses:

- the named export `Joyride`
- uncontrolled `run` + `continuous`, keyed by step (see §5)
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

`src/stores/onboarding-tour-store.ts` is a zustand store with `persist`, keyed `recruit-me:onboarding-tour`. It persists `{ userId, seenSteps }` and exposes `markSeen({ userId, step })` and `reset()`.

- **Version:** `persist`'s own `version: TOUR_VERSION`, with a `migrate` that returns empty progress, so a bump resets everyone.
- **User:** `readSeenTourSteps` (pure) returns `[]` when the stored `userId` isn't the viewer, and drops unknown step keys. `markSeen` for a different user starts the list over.
- **Hydration:** `skipHydration: true`; the host calls `persist.rehydrate()` after mount, so the server render and the first client render agree.
- **Mounted targets:** the store also holds a non-persisted `mountedTargets` list (see §7).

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
| `CompanyStart` | hiring, first visit; expires on `HasRole` | `SetupCreateRole`: "Start with a role. Every assessment belongs to one." |
| `RolesRevealed` | `HasRole` | `NavRoles`: "Your roles live here." then `RoleAddAssessment`: "Add the assessment candidates for this role will take." |
| `AssessmentDraft` | `HasDraftAssessment`; expires on `HasPublishedAssessment` | `StudioPublish`: "It's a draft. Publish it so you can send it." |
| `SearchRevealed` | `HasPublishedAssessment` | `NavSearch`: "Find candidates and send it to them." then `CopilotCard`: "Or ask Copilot to do it." then `NavSettings` (only if GitHub isn't connected): "Connect GitHub first. Sending needs it." |
| `AssessmentsRevealed` | `HasSentAssessment` | `NavAssessments`: "Track every assessment you've sent." then `NavCandidates`: "Everyone you've sent one to." |
| `CandidateWelcome` | assessment intent, first visit | `NavAssessments`: "Invites from companies arrive here." then `NavGithub`: "Connect GitHub. You'll need it to accept." |

## 4. Resolver

`src/lib/helpers/onboarding/resolve-pending-tour-step.ts` is pure and unit tested. It takes `{ intent, isDismissed, isOwner, isGithubConnected, isMobile, milestones, seenSteps, mountedTargets }` and returns the first step in order, with its targets, that is:

- for the viewer's intent,
- not dismissed,
- not seen,
- has its `firesWhen` met and its `expiresWhen` not met,
- and, after dropping targets whose `onlyIf` fails and mapping sidebar targets to `SidebarTrigger` on mobile, has every target mounted.

`HasDraftAssessment` isn't sticky, so `AssessmentDraft` expires on publish rather than replaying on a second draft. A step waiting for its page doesn't block later steps whose targets are already on screen.

Hiring steps also need `isOwner`, so teammates who join an empty workspace are never spotlit. Their sidebar still grows, because that part is data-driven. A step whose milestone has since been passed still fires once, so each item gets its moment in order even after a skipped reload.

## 5. Host

`src/shared-components/onboarding-tour-host.tsx` (`"use client"`) is rendered by `AppShell` inside `SidebarProvider` for both contexts. Its props are a discriminated union on `context`. Both branches get `{ userId, onboarding }`; the workspace branch adds `{ isOwner, progress }`.

1. Rehydrate the store after mount and render nothing until then. Resolve the pending step from the store's `seenSteps` and `mountedTargets`, plus `isMobile` from `useSidebar`.
2. Map its targets to `GuidedTourStep`s (`selector: [data-tour="<id>"]`, placement, title, body) and render `<GuidedTour tourId={step}>` (§6). Once `markSeen` fires, the resolver moves on, and the new `tourId` starts the next tour.
3. **Mobile:** the sidebar is a modal Radix Sheet whose focus trap and outside-click dismissal fight the tooltip, which is portalled outside it. So the resolver points sidebar popovers at the header's `SidebarTrigger` (bottom-start) instead of opening the sheet.
4. `onEnd` calls `markSeen` however the step ended: finished, Esc or an overlay click, or a click on its target.

It fires on its own, with no event bus. For example, the role form's action refreshes the router (02 §5), the layout re-renders with `HasRole`, and the host resolves `RolesRevealed` and runs it on the role page it navigated to.

## 6. `GuidedTour`

`src/shared-components/guided-tour.tsx` is the project's one tour primitive; an ESLint `no-restricted-imports` rule keeps `react-joyride` out of every other file. It takes `{ tourId, steps: GuidedTourStep[], onEnd(reason: GuidedTourEndReason) }` and wraps an uncontrolled `<Joyride run continuous>`, keyed by the tour id and its selectors.

- **Overlay:** joyride's own, with `overlayColor` set to `--background` at 60%.
- **Glide:** joyride unmounts the tooltip between steps, so it would vanish and reappear somewhere else. On Next or Back the tour notes where the tooltip sat, and on the next step's `EVENTS.TOOLTIP` it plays a FLIP animation on the floater: a `translate` from the old spot to zero, `composite: "add"` so it rides on top of Floating UI's own transform. Reduced motion skips it.
- **Tooltip:** a shadcn `Card`, 320px, with "Step n of m" when there is more than one step, the title and body, a ghost Back button from the second step on, and a `PrimaryCtaButton` showing "Next", or "Got it" on the last step. `tooltipProps` is spread on the root for focus trapping and ARIA.
- **Fade-out:** "Got it" fades the tooltip and overlay out over `GUIDED_TOUR_TRANSITION_MS` before the tour ends. Esc and a target click end it at once.
- **Clicking a spotlit target ends the tour.** Joyride's overlay (z-100) sits above Radix dialogs (z-50), so clicking "New role" would otherwise open the dialog under it. A capture-phase document click listener catches clicks inside any step's selector.

## 7. Targets

Each target registers itself in the store's `mountedTargets` while it is mounted, through `useTourAnchor(target)`. That replaces matching page targets by pathname: page targets render conditionally (Publish only on a draft, Add assessment only for managers), and nav targets are unmounted inside the closed mobile sheet. So a step never burns on a joyride timeout, and no route patterns need maintaining.

- `app-sidebar.tsx` has a `NavItem` sub-component that calls `useTourAnchor(item.tourId)` and renders `data-tour={item.tourId}` on each nav `SidebarMenuButton`. `CopilotSidebarCard` does the same with `copilot-card`.
- `app-shell-header.tsx` anchors `SidebarTrigger`, registered only on mobile.
- `AppNavItem` gains `tourId?: TourTarget` in `src/lib/types/app-shell.ts`. 02 left it out because nothing read it yet.
- `buildWorkspaceNavGroups` and `CANDIDATE_NAV_GROUPS` set `tourId` on Roles, Candidates, Assessments, Search, Settings and GitHub.
- Page targets are wrapped in `<TourAnchor target>` (`src/shared-components/tour-anchor.tsx`, an `inline-flex` span that registers itself):
  - the Create role action in `get-started-box.tsx` (`StepAction`)
  - the Add assessment button in `roles/[roleId]/components/role-panel.tsx`
  - the Publish button in `role-assessment-studio.tsx`

## 8. Dismiss action

The tooltip has no Skip button; the viewer steps back and forth with Back and Next. `restartOnboardingTour` lives in `src/app/welcome/actions.ts`, the onboarding actions file both shells already import. It is a `createAuthenticatedAction` with no input and `refreshRouter: true`, and calls `clearOnboardingTourDismissed` in `src/server/services/onboarding/`.

The account menu has a "Restart tour" item in both contexts. It clears the dismissed column and resets the local store, which is useful for QA.

## Tests

`resolvePendingTourStep`:
- ordering
- an owner-only hiring step
- a dismissed tour returns null
- seen steps are skipped
- `expiresWhen`
- `onlyIf` GitHub
- a step waits for its page target without blocking a later ready step
- mobile retargets sidebar popovers to the menu button
- the candidate path
- an assessment-intent user never gets hiring steps

`readSeenTourSteps`: a user mismatch gives `[]`, and unknown keys are dropped. The version reset is `persist`'s own `migrate`.

## QA

1. A fresh hiring owner lands on Overview, and the Create role button is spotlit.
2. Create a role. On the role page, Roles is spotlit, then Add assessment.
3. Create an assessment. In the studio, Publish is spotlit.
4. Publish. Search, then the Copilot card, then Settings if GitHub isn't connected, are spotlit.
5. Send from Search. Assessments, then Candidates, are spotlit, and nothing fires again.
6. Back on a step's second popover glides the tooltip back to the first; "Got it" on the last fades the tour out.
7. A teammate joins by link: their sidebar grows but nothing is spotlit.
8. The assessment intent gets the two-step candidate spotlight once.
9. On mobile, nav steps point at the header menu button.
10. Bump `TOUR_VERSION` locally: in-progress spotlights replay from the current milestone.
11. Esc on a step marks only that step seen.
12. Clicking the spotlit "New role" opens its dialog with no overlay left over it.
