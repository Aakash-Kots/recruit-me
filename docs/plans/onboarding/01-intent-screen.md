# 01 — Intent screen

## Goal

Every account answers **"What are you here for?"** once, on a full-screen page, before it reaches either shell. The answer is stored on `user` and from then on decides the default landing page:

- **Hiring** lands on `/org`, which already sends people with no workspace to `/org/new`.
- **Taking an assessment** lands on `/dashboard/assessments`.

The candidate/company toggle on sign-up is removed.

## Depends on

Nothing in this series. It reuses:

- `requireUser` / `getUser` (`src/server/auth.ts`)
- `resolveSafeCallbackPath`, `buildAuthRouteHref` (`src/lib/helpers/auth/`)
- `REQUEST_PATHNAME_HEADER`, which the middleware sets so a gate can rebuild the current path (`src/middleware.ts`)
- `listUserOrganizations` (`src/server/services/organizations/`)
- `WorkspaceEntryRedirect` (`src/app/org/components/workspace-entry-redirect.tsx`), for the hiring home
- `createAuthenticatedAction` (`src/server/action-helpers.ts`)
- `PrimaryCtaButton` and the glass surface styles from the page header redesign

---

## 1. Schema

In `src/server/db/schema.ts`, next to `platformRoleEnum`:

```ts
export const userPrimaryIntentEnum = pgEnum("user_primary_intent", ["hiring", "assessment"]);
```

On `user`, following the `platformRole` precedent (a real column, **not** a Better Auth `additionalField`, so it never rides in a stale session):

- `primaryIntent: userPrimaryIntentEnum("primary_intent")`, nullable. Null means the user hasn't answered yet.
- `onboardingTourDismissedAt: timestamp("onboarding_tour_dismissed_at")`, nullable. It is used by 02 and 03 but lives here so the schema changes once.

TS enum `UserPrimaryIntent { Hiring = "hiring", Assessment = "assessment" }` goes in `src/lib/enums/onboarding.ts`, with identical values.

The user runs `db:generate` + `db:migrate`. Existing rows stay null, so every existing user sees the picker once (section 5).

## 2. Reading the intent

Better Auth's session user doesn't carry the column, so add `findUserOnboardingState({ userId })` in `src/server/services/onboarding/find-user-onboarding-state.ts`. It returns `{ primaryIntent, tourDismissedAt }`. Wrap the call site in React `cache` next to `getUser`, so the gate and the layouts share one query per request.

## 3. `/welcome`: picker and router

`src/app/welcome/page.tsx` sits outside both shells, is full screen and gets its own page-shaped `loading.tsx`. The page is a thin shell around a server `WelcomePanel`, and both render inside `OnboardingFrame`: `EntryFrame`'s narrow column can't hold two cards side by side. Add `AppRoute.Welcome = "/welcome"` and add it to `PROTECTED_ROUTES` in `src/middleware.ts`.

Server side:

1. Call `requireUser()`.
2. Load the onboarding state.
3. **If the intent is set,** `redirect(resolveIntentHome({ intent, callbackPath }))`. That makes `/welcome` the default post-auth destination for everyone (section 6).
4. **Otherwise,** render `<IntentPicker callbackPath={…} />`.

`resolveIntentHome` is a pure helper in `src/lib/helpers/onboarding/resolve-intent-home.ts`. An explicit safe callback other than `/welcome` or `/dashboard` wins. Otherwise hiring goes to `AppRoute.OrgRoot` and assessment goes to `AppRoute.Assessments`. It is unit tested.

Picker UI (`src/app/welcome/components/intent-picker.tsx`):

- Centred on a quiet full-bleed background, with the product mark top-left and a sign-out link top-right, and no sidebar.
- Heading "What are you here for?" and a one-line subheading.
- Two large glass cards side by side (stacked on mobile), built as `IntentOptionCard` sub-components. Each has a Phosphor icon (`Briefcase` for Hiring, `Code` for Taking an assessment), a title, one sentence of what happens next, `cursor-pointer` and a clear hover/focus ring. The copy lives in `src/lib/constants/onboarding.ts` as `Record<UserPrimaryIntent, IntentOptionCopy>`.
- Clicking a card commits at once: the card shows a pending state, the action runs, and the client navigates to the destination the action returns (`router.replace` + `router.refresh`). There is no extra "Continue" button. The whole choice is one click.

## 4. Action and service

`src/app/welcome/actions.ts` defines `chooseIntent`, a `createAuthenticatedAction` with `chooseIntentSchema` (in `src/lib/schemas.ts`: `{ intent: z.enum(UserPrimaryIntent), callbackPath: z.string() }`). It calls the service, re-runs `resolveSafeCallbackPath` on the callback and returns `{ destinationPath: resolveIntentHome(…) }`. Actions in this repo never call `redirect()`; the client navigates.

`src/server/services/onboarding/set-primary-intent.ts` does two things in one update:

1. It sets `primaryIntent`.
2. **If the user already belongs to a workspace,** it also sets `onboardingTourDismissedAt = now()`. The tour is for someone who chooses Hiring before they have a workspace. Existing members would otherwise get every milestone's spotlight replayed at once.

## 5. The gate

`requireUserWithIntent()` in `src/server/auth.ts` calls `requireUser()`, loads the onboarding state and, if the intent is null, redirects to `/welcome?callbackURL=<current path>`. It rebuilds the path from `REQUEST_PATHNAME_HEADER`, the same way `requireUser` does. It returns `{ user, onboarding }` so layouts don't query twice.

Call it from:

- `src/app/dashboard/(shell)/layout.tsx`
- `src/app/org/[orgSlug]/layout.tsx`
- `WorkspaceEntryRedirect`, which renders the `/org` entry (pages stay thin shells)

**Don't** gate `/org/new`, `/org/join/[token]`, `/org/invitations/[invitationId]`, or the workbench and follow-up routes under `src/app/dashboard/(workbench)/`. A candidate mid-assessment must never be interrupted.

### Inferring intent instead of asking

People who clearly came to hire skip the picker. `acceptJoinLink` (`src/server/services/organizations/accept-join-link.ts`) and the `acceptWorkspaceInvitation` action (`src/app/org/actions.ts:45`) call `setPrimaryIntentIfUnset({ userId, intent: Hiring })`. That service only fills a null intent, never overwrites one, and doesn't touch the dismissed flag (teammates aren't tour-eligible anyway; see 03).

## 6. Sign-up and login

- **Delete:**
  - `AuthAudience` (`src/lib/enums/auth.ts`)
  - `resolve-auth-audience.ts`
  - `auth-audience-toggle.tsx`
  - `AUTH_AUDIENCE_NEW_USER_ROUTES` / `AUTH_AUDIENCE_RETURNING_ROUTES`
  - `AuthAudienceRouteInput`, `AuthDestinations`
  - `resolveAuthDestinations`: once both new and returning users default to `/welcome` it only returns the callback, so the card passes `callbackPath` straight through
  - `buildSignupHref`: without the audience it is just `buildAuthRouteHref({ route: AppRoute.Signup, … })`
  - `ExampleSearchCard` and its constants/types, which only the company preview used
  - the `?as=` param read in `signup/page.tsx`
- **Collapse to one variant:**
  - `SIGNUP_NEXT_STEPS` and `SIGNUP_PREVIEW_COPY` (`src/lib/constants/auth-form.ts`) become a single audience-free version. The next-steps strip becomes "Account, What you're here for, Get set up".
  - `AUDIENCE_TYPEWRITER_LINES` (`src/lib/constants/typewriter.ts`) merges into one list.
- **Login:** the "find work / start hiring" links in `auth-form.tsx` become one "Create an account" link.
- **Routing:**
  - GitHub's `callbackUrl` and `newUserCallbackUrl` are both the callback path, which defaults to `/welcome`.
  - `redirectSignedInUser` keeps its shape. The default callback moves from `/dashboard` to `/welcome`, so a signed-in visitor of `/login` is routed by intent.
  - `buildAuthRouteHref` omits `?callbackURL=` for `/welcome` (the new default) instead of `/dashboard`.
- **Landing pages:** "Build my profile" links (`landing-nav.tsx`, `hero-section.tsx`, `final-cta-section.tsx`) keep pointing at `/signup`. Copy that promises a specific side can stay; the picker asks right after.

`resolveSafeCallbackPath` now falls back to `AppRoute.Welcome` instead of `AppRoute.Dashboard`. Its callers (`requireUser`, `redirectSignedInUser`, the auth pages, `requestSignInLink`) all want the intent-routed default. `resolveIntentHome` still treats a `/dashboard` callback as neutral, so old links and the decline-invitation push land on the intent's home.

## Tests

- `resolveIntentHome`: each intent's home, a callback beats the home, `/welcome` and `/dashboard` callbacks are ignored.
- `resolveSafeCallbackPath`, `buildAuthRouteHref`, `requestSignInLink`, middleware: the default is `/welcome`, and `/welcome` is protected and gets the pathname header.
- Delete the tests for `resolveAuthAudience`, `resolveAuthDestinations` and `buildSignupHref`.

## QA

1. A fresh email sign-up with no callback lands on `/welcome`. Choosing Hiring goes to `/org/new`.
2. A fresh GitHub sign-up with no callback lands on `/welcome`. Choosing Taking an assessment goes to `/dashboard/assessments`.
3. Logging back in skips the picker and lands on the intent's home.
4. An existing account (null intent) visiting `/org/<slug>` is sent to `/welcome?callbackURL=/org/<slug>`. Choosing Hiring returns it to `/org/<slug>`, with the full sidebar and no tour.
5. Signing up through a join link skips the picker: after joining, the intent is `hiring`.
6. A candidate on `/dashboard/assessments/<id>/workbench` with a null intent is never redirected.

Known gap: the gate rebuilds its callback from the pathname only, so a null-intent user arriving at `/org?github=…` loses that connect outcome once.
