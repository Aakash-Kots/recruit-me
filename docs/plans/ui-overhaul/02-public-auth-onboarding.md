# 02 — Public, Auth and Company Onboarding

This doc covers the pages a visitor sees before they're inside a workspace: the landing page, sign-in, sign-up, the root 404, and the four company onboarding routes under `/org`. It follows storyboard frames `storyboard.html#landing`, `#signin` (including its three state panels) and `#signup`. The onboarding pages and the 404 have no frame, so they use the same centred column as sign-in. It draws on the trace `01-public-auth-onboarding.md`, checked against the source. Bug-log entries UI-005 to UI-012 are closed here.

Everything below is UI work. No service, query, action, API route, schema or Better Auth config changes. The sign-up choice changes only which existing callback is passed.

## Slices

| # | Branch | Scope | Depends on |
|---|---|---|---|
| 1 | `ui-auth-form` | `/login` and `/signup` rebuilt as a plain form on a new shared `EntryFrame` column (mark, theme toggle). Cycling typewriter. Sign-in link "check your email" state with a resend countdown. Trimmed reducer. The terminal components and constants are deleted. Owns the restyle of `src/shared-components/github-auth-button.tsx`. | `ui-kit` (doc 01) |
| 2 | `ui-signup-audience` | "I'm looking for work / I'm hiring" choice on sign-up, preselected by `?as=`. A destination helper feeds the email sign-up redirect, the GitHub `callbackURL` / `newUserCallbackURL` and the signed-in bounce. Shared example profile and example search cards, the preview pane, the next-steps strip, and the "Find work / start hiring" links on `/login`. | `ui-auth-form` |
| 3 | `ui-landing` | `/` rebuilt as static sections from the storyboard. Magic UI sections, the animated contribution graph, `LANDING_HERO_STATS` and the bento copy removed. Every call to action goes to `/signup?as=…`. | `ui-signup-audience` |
| 4 | `ui-org-entry` | `/org/new`, `/org/join/[token]`, `/org/invitations/[invitationId]` and the root 404 moved onto `EntryFrame`. `OrgEntryFrame` deleted. A switch-account control on the invitation email-mismatch state. `/org` itself is unchanged. | `ui-auth-form` |

## Decisions needed

- **An explicit `callbackURL` vs `?as=`.** A visitor can arrive at `/signup?as=company&callbackURL=/org/invitations/abc` from an invitation. *Proposed:* a safe, non-default `callbackURL` always wins. `?as=` picks the destination only when there is no callback. The choice still changes copy, field order and preview either way.
- **A returning GitHub user who picked "I'm hiring".** Better Auth sends existing users to `callbackURL`, and brand-new users to `newUserCallbackURL`. *Proposed:* company `newUserCallbackURL = /org/new` and `callbackURL = /org`. `/org` already sends a user with a workspace into it and a user without one to `/org/new`, so a returning user doesn't create a duplicate workspace. The same `/org` applies when a signed-in visitor opens `/signup?as=company`. Candidates get `/dashboard` everywhere.
- **Resend cooldown length.** The server allows `SIGN_IN_LINK_RATE_LIMIT` (3) links per `SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS` (900 s) per email, in a fixed window. *Proposed:* the countdown is `SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS / SIGN_IN_LINK_RATE_LIMIT` (5:00), derived in `src/lib/constants/auth.ts`. At that pace the button can't lead a reader into the rate-limit error. The alternative, a flat 60 s, matches the storyboard's "0:42" better, but lets a fourth click hit `SignInLinkRateLimitError`. That error is still shown correctly.
- **The unknown-email offer on `/login`.** *Proposed:* it switches the form to sign-up in place on `/login`, with the email carried in component state, as it does today. It doesn't navigate to `/signup?email=…`, which would put an address in the URL. The in-place sign-up form is the same component `/signup` renders, including the audience choice (defaults to candidate).
- **Rename the terminal vocabulary.** *Proposed:* yes, as a mechanical rename in `ui-auth-form`. Nothing is a terminal any more:
  - `AuthTerminalMode` → `AuthFlowMode`
  - `src/lib/constants/auth-terminal.ts` → `auth-form.ts`
  - `reduce-auth-terminal.ts` → `reduce-auth-form.ts`
  - `resolve-auth-terminal-step.ts` → `resolve-auth-form-field.ts`
  - the matching enums, types and tests

  The rest of this doc uses today's names so they can be found.
- **Switch account on the invitation email-mismatch state.** Today the page tells the reader to sign in with the invited address but offers no way to sign out. *Proposed:* add "Sign out and switch account". It calls the existing Better Auth client `signOut`, which `SignOutButton` already uses, then sends the reader to `/login?callbackURL=/org/invitations/<id>`. No backend involved. If declined, the state keeps today's single "Back to your profile" button.

---

## `/` — Landing

### Today
The landing page is a static marketing page: `src/app/(landing)/page.tsx` composes six sections, and `layout.tsx` adds `LandingNav` and `LandingFooter`.
- **Magic UI everywhere:** AnimatedGridPattern, AnimatedShinyText, BorderBeam, NumberTicker, BlurFade, Ripple, Safari, AnimatedList, BentoGrid, the shadcn Terminal, and a forced-dark section.
- **Contribution graph:** `HeroSection` renders an animated client `ContributionGraph` from `generateContributionGraph` (a pure seeded helper, anchored on `new Date()`).
- **Brand mark:** the nav and footer use Phosphor's `GithubLogo`.
- **Calls to action:** they point at `/signup` (always "Build my profile"), at `#audiences` (scroll only), and, from the business card, at `/org/new`.

Key files:
- `src/app/(landing)/components/*`
- `src/lib/constants/landing.ts`
- `src/lib/enums/landing.ts`
- `src/lib/types/landing.ts`
- `src/lib/constants/contributions.ts`

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `generateContributionGraph` (pure, no I/O) | RSC read | `hero-section.tsx`, `bento-section.tsx` | Moved: the example profile cards call it with a fixed `anchorDate` and slice the last weeks, rendered as a static grid |
| `ThemeToggle` (next-themes, local storage) | — | `landing-nav.tsx` | Kept |

No other reads, actions or transports.

### Target
`storyboard.html#landing`.
- **Nav:** the kit brand mark and "recruit-me" wordmark link to `/`. Links: "For companies" and "For candidates" (set the audience, scroll to How it works), and "How it works". Then the theme toggle, a ghost "Sign in" button (`/login`) and a primary "Get started" button (`/signup?as=<current audience>`).
- **Hero:**
  - Headline "Hire from what engineers actually shipped." and its sub line.
  - An audience toggle: "I'm hiring" (default) and "I'm looking for work".
  - The cycling typewriter with that side's lines.
  - One primary call to action: "Start hiring" → `/signup?as=company` or "Build my profile" → `/signup?as=candidate`.
  - On the right, the example search card (company) or the example profile card (candidate).
- **"A résumé is a claim. This is the evidence.":** three claim → evidence rows, labelled from `CLAIM_VERDICT_LABELS` ("Corroborated", "Partly corroborated", "Conflicts with evidence"). This is the company-facing verdict policy (ruling 2 / `candidate-verdict-badge.tsx`): gray, filled only when checkable, no icons, no green or red. Citations render as plain mono text, not links, since the example has nowhere to go.
- **How it works:** a tab control bound to the same audience state as the hero toggle, with four numbered steps per side and their small static visuals.
- **Assessments spotlight:** a four-item checklist — a real repository with CI, provisioned when the candidate accepts; a browser workbench with an editor, terminal and AI assistant; every push, PR, CI run and prompt on the company's timeline; "Submitting freezes the repository, so what gets reviewed is what was submitted" — beside a bordered box holding an example activity log. That last item states the freeze-on-submit policy (ruling 12): the repository freezes when the candidate submits, not at the due date: this copy must not say otherwise. Terminal styling is allowed here because it is literally a log.
- **Candidates stay in control:** three items (opt in to search, see what companies see, other repos stay yours).
- **"Coming next" row:** a single row with a gray label for live demo capture.
- **Closing call to action:** "Hire on evidence." with "Start hiring" and "Build my profile".
- **Footer:** mark, wordmark, "Sign in" link.
- No grid pattern, border glow, ripple, number counters, BlurFade or forced-dark section. The typewriter is the only motion.

### Changes
- **UI work:**
  - **Deleted from `src/app/(landing)/components/` (UI-012):**
    - `hero-section.tsx`, `problem-section.tsx`, `bento-section.tsx` (and all of its card copy, including the "Role-aware" card, UI-010)
    - `audience-split-section.tsx`, `demo-capture-section.tsx`, `final-cta-section.tsx`
    - `contribution-graph.tsx` (animated, client)
  - **Rebuilt:** `landing-nav.tsx` and `landing-footer.tsx`.
  - **Deleted with their last consumer:**
    - `src/shadcn-components/animated-grid-pattern.tsx`, `number-ticker.tsx`, `ripple.tsx`, `safari.tsx`, `animated-list.tsx`, `bento-grid.tsx`, `terminal.tsx`
    - `CONTRIBUTION_CELL_STAGGER_MS`, `CONTRIBUTION_PULSE_INTERVAL_MS`, `CONTRIBUTION_PULSE_DURATION_MS`
    - the `contribution-cell*` keyframes and classes in `src/app/globals.css`
  - **Kept, still used elsewhere:** `animated-shiny-text`, `border-beam`, `blur-fade`. `generateContributionGraph` and its snapshot test are also kept.
  - **Constants and types:**
    - `LANDING_HERO_STATS` and `LandingHeroStat` are deleted (UI-011).
    - `LANDING_NAV_LINKS` and `LandingSectionId` are rewritten for the new sections (`Evidence`, `HowItWorks`, `Assessments`, `Control`). The old `Problem`, `Features`, `Audiences` and `DemoCapture` go.
  - **New static server sections** in `src/app/(landing)/components/`:
    - `landing-hero.tsx`
    - `claim-evidence-section.tsx`
    - `how-it-works-section.tsx`
    - `assessment-spotlight-section.tsx`
    - `candidate-control-section.tsx`
    - `coming-next-row.tsx`
    - `closing-cta-section.tsx`

    Their copy lives in `src/lib/constants/landing.ts`.
  - **Audience state:** a small client `LandingAudienceScope` in `(landing)/layout.tsx` wraps nav, main and footer. It holds `AuthAudience` (slice 2) and sets `data-audience` on its wrapper. Sections render both variants and show one with `group-data-[audience=…]` variants, so they stay server-rendered. The hero toggle, the How it works tabs and the nav's "For …" links write the same state. The typewriter is keyed by audience, so it restarts on a switch.
  - **Shared pieces from slice 2:** the hero's preview cards are the same `ExampleSearchCard` and `ExampleProfileCard` sign-up uses. The hero typewriter uses `TypewriterLines` with `AUDIENCE_TYPEWRITER_LINES` (slice 1/2), so the lines continue into sign-up.
  - **Mark:** the brand mark is the kit mark, not `GithubLogo` (UI-006).
  - **Calls to action:** every one resolves to a real route (UI-008, UI-009):
    - `/signup?as=company`, `/signup?as=candidate`, `/login`
    - none link to `/org/new` or a scroll-only anchor
    - a signed-in visitor clicking one is bounced by the sign-up page (see `/signup`)
- **Later:**
  - **Live demo capture:** stays a one-row "Coming next" mention until the feature exists.

### Bugs closed
UI-006, UI-007, UI-008, UI-009, UI-010, UI-011, UI-012

### QA
Setup: a signed-out browser; a candidate account and a company account (member of at least one workspace) for the signed-in checks; OS reduced-motion toggle available.
1. [ ] Open `/` signed out → nav, hero, evidence, How it works, assessments spotlight, candidate control, "Coming next" row, closing call to action and footer render in that order. No grid pattern, glow, ripple, counters, fade-ins or forced-dark section.
2. [ ] Hero toggle defaults to "I'm hiring" → company typewriter lines, "Start hiring", example search card.
3. [ ] Click "I'm looking for work" → candidate lines restart from the first line; call to action reads "Build my profile"; example profile card shows; How it works tabs switch to "For candidates".
4. [ ] Switch the How it works tab back to "For companies" → the hero toggle, lines, call to action and card follow.
5. [ ] Typewriter types a line, holds, erases, types the next, and loops after the last line.
6. [ ] With reduced motion on, reload → the first line shows in full and never animates; no caret blink.
7. [ ] Nav "For companies" and "For candidates" → audience switches and the page scrolls to How it works; "How it works" scrolls there.
8. [ ] Nav "Sign in" → `/login`.
9. [ ] Nav "Get started" → `/signup?as=company`, or `/signup?as=candidate` after switching the audience.
10. [ ] Hero "Start hiring" → `/signup?as=company` with "I'm hiring" preselected; hero "Build my profile" → `/signup?as=candidate` with "I'm looking for work" preselected.
11. [ ] Closing "Start hiring" and "Build my profile" → the same two destinations.
12. [ ] Footer "Sign in" → `/login`.
13. [ ] No link on the page points to `/org/new` or to a `#` anchor that only scrolls in place of a call to action; evidence citations are not links.
14. [ ] Signed in as a candidate, click "Build my profile" → lands on `/dashboard`. Signed in as a company user, click "Start hiring" → lands on the first workspace via `/org`.
15. [ ] The brand mark is the recruit-me mark, not the GitHub logo, in nav and footer.
16. [ ] Theme toggle switches light/dark; every section (including the old forced-dark area's replacement) follows the theme.
17. [ ] Narrow viewport (375 px) → nav links collapse, hero stacks with the card below, no horizontal scroll.
18. [ ] Page source contains no `LANDING_HERO_STATS` figures, no "Phase 2" eyebrow, no bento cards.
19. [ ] Copy claims match shipped behaviour: search visibility is off by default; the visibility disclosure shows before an assessment starts.
20. [ ] Both themes checked; keyboard focus visible on every control (toggle, tabs, links, buttons); no console errors.

---

## `/login` — Sign in

### Today
`src/app/(auth)/login/page.tsx` calls `redirectSignedInUser({ callbackURL })` and renders `AuthTerminal` with `initialMode={null}`, a `callbackPath` from `resolveSafeCallbackPath`, and a `callbackError` from `resolveAuthCallbackError` (`?error=`). The terminal flow:
- It types a welcome with `useTypewriter`, then offers three mode buttons (`AuthModeChoice`).
- It reveals one field at a time (`AuthTerminalField`, `reduceAuthTerminal`, `resolveAuthTerminalStep`) inside one `<form>` (`AuthTerminalForm`), with a GitHub button and a "back" link.
- It submits through `useActionState` to Better Auth or `requestLoginSignInLink`.
- A sent link shows a one-line notice; there is no countdown.
- An unknown email offers "Create an account", which switches to sign-up in place with the email carried in state.

The `(auth)/layout.tsx` has no logo and no theme toggle.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `redirectSignedInUser` → `getUser` (`auth.api.getSession`) | RSC read | `src/server/auth.ts` | Kept |
| Signed-in bounce to `resolveSafeCallbackPath(callbackURL)` | redirect | `src/server/auth.ts` | Kept |
| `signIn.email` | Better Auth client | `auth-terminal-form.tsx` → `src/lib/auth-client.ts` | Kept |
| `signUp.email` (in-place sign-up after the unknown-email offer) | Better Auth client | `auth-terminal-form.tsx` | Kept; destination from the slice 2 helper |
| `authClient.signIn.social` (`callbackURL`, `newUserCallbackURL`, `errorCallbackURL`) | Better Auth client | `src/shared-components/github-auth-button.tsx` | Kept |
| `requestLoginSignInLink` | server action | `src/app/(auth)/actions.ts` | Kept; also called by Resend |
| GitHub OAuth failure → `/login?error=<code>` | redirect | Better Auth, `errorCallbackURL` from `buildAuthRouteHref` | Kept |
| Dead sign-in link → `/login?error=<code>` | redirect | Better Auth magic-link verify, `errorCallbackURL` set in `request-sign-in-link.ts` | Kept |
| Sign-in link email → `callbackPath` | external link | `send-magic-link.ts` | Kept |
| Success → `router.replace(callbackPath)` + `router.refresh()` | redirect | `auth-terminal-form.tsx` | Kept |

### Target
`storyboard.html#signin` and its three state panels.
- **`EntryFrame` column (new `src/shared-components/entry-frame.tsx`):**
  - top-aligned and narrow
  - theme toggle in the top-right corner
  - the kit mark linking to `/`
  - heading "Sign in to recruit-me"
  - below the heading, `TypewriterLines` with the sign-in lines: "a profile built from what you actually shipped." / "hire from commits, not keywords." / "every claim checked against the code behind it." / "assessments in a real repo, reviewed like a pull request."
- **Card:**
  - "Continue with GitHub" first
  - an "or sign in with email" divider
  - Email address and Password, both visible, with visible labels
  - primary "Sign in"
  - a text link "Email me a sign-in link instead"
- **Below the card:** "New to recruit-me? Find work or start hiring" (slice 2). "Find work" goes to `/signup?as=candidate` and "start hiring" to `/signup?as=company`, each keeping the page's `callbackURL`.
- **Returned from GitHub with an error:** a red `AlertBanner` with the mapped message above the GitHub button, which reads "Try GitHub again". The email fields still show below.
- **Sign-in link mode:** the email field only, "Email me a link", and "Use a password instead".
- **Sign-in link sent:** the card content becomes a mail icon, "Check your email", "A sign-in link is on its way to **<email>**. It works once and expires in 15 minutes.", a disabled "Resend in m:ss" button that becomes "Resend link" at zero, and "Use a password instead".
- **No account for that email:** the email field keeps the value, an amber `AlertBanner` reads "No account uses that email yet.", a primary "Create an account with this email" button, and a "Try a different email" link.
- No "Forgot password?".

### Changes
- **UI work:**
  - **Kept as they are:**
    - **`toInitialState` error resume:** a callback error opens the matching flow (`resumeMode`) with the message already showing.
    - **`resolveAuthCallbackError` and `resolveOAuthErrorMessage`** with their message maps.
    - **`AUTH_ROUTE_SELF_HREF` / `buildAuthRouteHref`** for `errorCallbackURL`.
    - **`requestSession`:** per-mode schema check, Better Auth calls, `requestLoginSignInLink` and the `Sent` / `AccountNotFound` outcomes.
    - **The `useActionState` handler:** the transport-failure catch, and `router.replace` + `router.refresh` on success.
    - **The carried email:** `carriedEmail` stays in component state, never in the URL or the reducer, and is prefilled through a form keyed by mode.
    - **The unknown-email check:** `isAccountNotFoundCurrent` compares the email draft, so editing the field dismisses the offer.
    - **The step schemas and field attributes:** `AUTH_TERMINAL_STEP_SCHEMAS`, `AUTH_TERMINAL_STEP_ORDER` (now the render order), `…_INPUT_LABELS` (now visible labels), `…_INPUT_TYPES`, `…_PLACEHOLDERS`, `…_AUTOCOMPLETE`, `…_SUBMIT_LABELS` and `…_PENDING_LABELS`.
  - **Kept but trimmed:**
    - **`reduceAuthTerminal`** keeps `SwitchMode` (its phase guard goes) and `Step`, but only the field-error part: `Invalid` sets `fieldError`, a valid answer clears it.
    - **`AuthTerminalState`** becomes `{ mode, fieldError, isCallbackErrorVisible }`. `mode` is never null: `/login` starts on `SignIn`.
    - **`resolveAuthTerminalStep`** still validates one field, now on blur and before submit. Its outcome collapses to valid/invalid because nothing is revealed any more.
    - **Tests:** `tests/unit/auth/reduce-auth-terminal.test.ts` and `resolve-auth-terminal-step.test.ts` are updated to match.
  - **Becomes plain form UI:**
    - **Fields:** `AuthTerminalField` is replaced by kit `Label` + shadcn `Input` rows, with the inline error under the input (`aria-invalid`, `aria-describedby`). Enter submits natively; the Enter-advances handler goes.
    - **Status:** `AuthFormStatusRow` is replaced by kit `AlertBanner`s (red error, amber account-not-found) and the "Check your email" block.
    - **Flow chrome:** `AuthTerminalFlow` becomes the card layout.
  - **Deleted:**
    - **Components:** `AuthModeChoice`, `AuthTerminalWelcome`, `AuthTerminalReveal` (BlurFade), the `AnimatePresence` exit and the "back" control.
    - **State:** `AuthTerminalPhase`, the `FinishWelcome`, `ChooseMode` and `Back` dispatches, and `revealedStepCount`.
    - **Constants:** `AUTH_TERMINAL_WELCOME_TEXT`, `AUTH_TERMINAL_REVEAL_STEP_SECONDS`, `AUTH_TERMINAL_EXIT_SECONDS`, `AUTH_TERMINAL_MODE_COMMANDS`, `AUTH_TERMINAL_MODE_LABELS`, `AUTH_TERMINAL_STEP_LABELS` and `AUTH_TERMINAL_SECURITY_NOTE` ("asked one question at a time" is no longer true).
    - **Layout:** `(auth)/layout.tsx` becomes a bare pass-through or is removed in favour of `EntryFrame`.
  - **Typewriter reuse:**
    - `src/hooks/use-typewriter.ts` gains a `direction` input (`TypewriterDirection.Typing | Erasing`, new enum). While erasing, the same per-character timeout decrements. `onFinished` fires at full length when typing and at zero when erasing.
    - `text` may change once the erase has reached zero, so the next line types from an empty prefix without a remount.
    - The `isEnabled` / reduced-motion short-circuit is unchanged: it shows the full text and never erases. `skip` is removed (no remaining caller).
    - A new shared client component, `src/shared-components/typewriter-lines.tsx`, owns `{ lineIndex, direction }` through a small pure reducer that is guarded like `FinishWelcome`, because `onFinished` fires twice under StrictMode. A hold timer (effect; the external system is the timer) flips Typing to Erasing, and erase-finished advances the line.
    - It renders the first line in `sr-only`, the animated text `aria-hidden`, and `TerminalCaret`.
    - Timings and line sets go in `src/lib/constants/typewriter.ts`: `SIGN_IN_TYPEWRITER_LINES` and `AUDIENCE_TYPEWRITER_LINES`, keyed by `AuthAudience` in slice 2.
  - **Resend countdown:**
    - The `Notice` variant of `AuthFormState` carries `email` (as `AccountNotFound` does), so the sent state can name the address and resubmit it.
    - A countdown hook (timer effect) starts from `SIGN_IN_LINK_RESEND_COOLDOWN_SECONDS` (see Decisions) when the state becomes `Notice`.
    - "Resend link" calls the same `requestLoginSignInLink` with the same email and `callbackPath`, and restarts the countdown on success. A `SignInLinkRateLimitError` shows as a red `AlertBanner`.
  - **Mode switches:**
    - "Email me a sign-in link instead" and "Use a password instead" dispatch `SwitchMode` and carry the current email draft through `carriedEmail`. Today only the unknown-email offer carries it.
    - "Try a different email" clears the draft and focuses the email field.
    - `SIGN_IN_LINK_SIGN_UP_OFFER_LABEL` becomes "Create an account with this email".
  - **GitHub button:** the label constant splits per state ("Continue with GitHub" / "Try GitHub again" / "Sign up with GitHub"). `ui-auth-form` owns `github-auth-button.tsx`'s restyle to fit the new card; the component itself changes only to receive the label. Its own `errorMessage` state (set when `signIn.social` / `linkSocial` itself returns an error, before any redirect) is unchanged and stays inline under the button, separate from the page's `AlertBanner` for a returned `?error=`. Any later slice that edits this file — the candidate GitHub-resume slice, `ui-candidate-github-resume` in `03-ui-candidate-github-resume.md` — depends on `ui-auth-form`.
- **Later:**
  - **"Forgot password?" / password reset:** needs a Better Auth `sendResetPassword` handler, an email template and a reset route. The sign-in link is the only recovery path today.

### Bugs closed
UI-005; UI-003 in part (auth pages gain a theme toggle; the system-theme default lands in the tokens slice, doc 01)

### QA
Setup: signed-out browser; account A with email + password; account B signed up with GitHub; an email with no account; Redis running; email on the console transport (`RESEND_API_KEY` unset) so sign-in links print to the server log; a workspace with an open join link and a pending invitation addressed to account A's email.
1. [ ] Open `/login` → mark, heading, cycling sign-in lines, GitHub button first, email and password both visible, "Sign in", "Email me a sign-in link instead", "Find work / start hiring" links, theme toggle. No mode-choice screen.
2. [ ] Let a password manager fill → it fills email and password together.
3. [ ] Blur the email field with "not-an-email" → inline "Enter a valid email address" under the field, `aria-invalid` set; fix it → error clears.
4. [ ] Submit with an empty password → inline "Enter your password"; nothing is sent.
5. [ ] Sign in as A with a wrong password → red `AlertBanner` with Better Auth's message; both fields keep their values and stay editable.
6. [ ] Sign in as A correctly → button shows "Signing in…" and is disabled, then lands on `/dashboard`.
7. [ ] Click "Continue with GitHub", then cancel on GitHub → returns to `/login?error=access_denied`, the form is already open with the red `AlertBanner` "GitHub authorization was cancelled. Nothing was connected." and the button reads "Try GitHub again".
8. [ ] Block the `signIn.social` request itself (devtools, before any redirect happens) and click "Continue with GitHub" → the page never navigates; `GithubAuthButton` shows its own inline error under the button ("Something went wrong. Please try again." or Better Auth's message), separate from the page's `AlertBanner`; the rest of the form stays usable and a retry succeeds normally.
9. [ ] Visit `/login?error=account_already_linked_to_different_user` and `/login?error=some_unknown_code` → the mapped message, then the generic fallback message.
10. [ ] From an error return, switch to "Email me a sign-in link instead" → the `AlertBanner` clears.
11. [ ] "Try GitHub again" as B → lands on `/dashboard`.
12. [ ] Type A's email, click "Email me a sign-in link instead" → sign-in link mode with the email carried into the field.
13. [ ] "Email me a link" → "Sending…", then "Check your email" names A's address and says it expires in 15 minutes; the button reads "Resend in m:ss" and is disabled, counting down each second.
14. [ ] Wait for zero (or shorten the constant locally) → "Resend link" is enabled; click it → a second link prints to the log and the countdown restarts.
15. [ ] Keep resending past the limit → red `AlertBanner` with the rate-limit message; the page does not crash.
16. [ ] "Use a password instead" from the sent state → password mode with A's email prefilled.
17. [ ] Open the printed sign-in link → signed in, lands on `/dashboard`.
18. [ ] Reuse the same link → `/login?error=INVALID_TOKEN` opens directly in sign-in link mode with "That link has expired or was already used…".
19. [ ] In sign-in link mode submit the unknown email → amber `AlertBanner` "No account uses that email yet.", "Create an account with this email" and "Try a different email"; the submit button is hidden.
20. [ ] Edit one character of that email → the `AlertBanner` and offer disappear and the submit button returns.
21. [ ] "Try a different email" → field cleared and focused, offer gone.
22. [ ] Submit the unknown email again, click "Create an account with this email" → the same page switches to the sign-up form (heading "Create your account", candidate preselected) with the email prefilled; the URL contains no email.
23. [ ] Complete that sign-up → lands on `/dashboard`.
24. [ ] Signed in, open `/login` → redirected to `/dashboard` before any form renders; open `/login?callbackURL=/dashboard/resume` → redirected to `/dashboard/resume`; open `/login?callbackURL=//evil.example` → redirected to `/dashboard`.
25. [ ] Signed out, open the join link `/org/join/<token>` → redirected to `/login?callbackURL=%2Forg%2Fjoin%2F<token>`; sign in as A with a password → lands back on the join page.
26. [ ] Repeat with the invitation `/org/invitations/<id>` → `callbackURL` preserved; sign in with GitHub → lands back on the invitation page.
27. [ ] Repeat with the invitation, but use "Email me a sign-in link" → the emailed link lands on the invitation page.
28. [ ] Repeat with the invitation, start GitHub and cancel → the error return URL still carries the invitation `callbackURL`; the next successful sign-in lands on the invitation.
29. [ ] From `/login?callbackURL=/org/invitations/<id>` click "start hiring" → `/signup?as=company&callbackURL=%2Forg%2Finvitations%2F<id>`.
30. [ ] Reduced motion on → the first sign-in line shows static.
31. [ ] 375 px viewport → single column, no horizontal scroll, inputs don't trigger iOS zoom (16 px text).
32. [ ] Both themes checked; keyboard focus visible on every control (tab order: theme toggle, GitHub, email, password, submit, links); no console errors.

---

## `/signup` — Sign up

### Today
`src/app/(auth)/signup/page.tsx` reads `callbackURL` and `error`, calls `redirectSignedInUser`, and renders the same `AuthTerminal` with `initialMode={AuthTerminalMode.SignUp}`, so the welcome types and the name / email / password fields reveal one by one. Its "back" link leads to the mode choice, so sign-in and sign-in link can also run in place here. Every sign-up lands on `callbackPath` (default `/dashboard`). `AuthTerminalFlow` passes the same `callbackPath` to GitHub's `callbackUrl` and `newUserCallbackUrl`. `?as=` is not read anywhere.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `redirectSignedInUser` → `getUser` | RSC read | `src/server/auth.ts` | Kept; receives the audience-aware destination |
| Signed-in bounce | redirect | `src/server/auth.ts` | Kept; `/org` for `?as=company` with no callback |
| `signUp.email` | Better Auth client | `auth-terminal-form.tsx` | Kept |
| Success → `router.replace(callbackPath)` + `router.refresh()` | redirect | `auth-terminal-form.tsx` | Kept; path from the destination helper |
| `authClient.signIn.social` | Better Auth client | `github-auth-button.tsx` | Kept; `callbackURL` and `newUserCallbackURL` now differ by audience |
| GitHub OAuth failure → `/signup?error=<code>` | redirect | Better Auth, `errorCallbackURL` | Kept; URL also carries `as` |
| `signIn.email`, `requestLoginSignInLink` (reachable today through "back") | Better Auth client, server action | `auth-terminal-form.tsx` | Moved: sign-in runs on `/login`, reached by "Already have an account? Sign in" |

### Target
`storyboard.html#signup`.
- **`EntryFrame` column:** mark, heading "Create your account", and an audience toggle ("I'm looking for work" / "I'm hiring"). Below it, `TypewriterLines` keyed by audience:
  - **Candidate:** "a profile built from what you actually shipped." / "let your commits make the case." / "show the work behind every line of your resume." / "one assessment, reviewed like a real pull request."
  - **Company:** "hire from commits, not keywords." / "every claim checked against the code behind it." / "see how candidates work, not how they interview." / "assessments in a real repo, reviewed like a pull request."
- **Card, candidate order:** "Sign up with GitHub", "or use your email", Name, Email address, Password (hint "At least 8 characters"), "Create account".
- **Card, company order:** Name, Work email, Password, "Create account", "or", "Sign up with GitHub".
- **Next-steps strip:**
  - **Candidate:** 1 Account → 2 Connect GitHub → 3 Add resume.
  - **Company:** 1 Account → 2 Company workspace → 3 Invite team.
- **Below the card:** "Already have an account? Sign in" goes to `/login`, keeping the explicit `callbackURL`.
- **Preview pane (wide screens only):**
  - **Candidate:** "What your profile becomes" with `ExampleProfileCard`.
  - **Company:** "What your workspace does" with `ExampleSearchCard` plus a static pipeline distribution row.
- **Error return:** the same red `AlertBanner` and "Try GitHub again" as `/login`, with the chosen audience still selected.

### Changes
- **UI work:**
  - **Where `?as=` is read:**
    - `signup/page.tsx` adds `as?: string` to `searchParams`.
    - A new lookup helper, `src/lib/helpers/auth/resolve-auth-audience.ts`, narrows it to `AuthAudience | null`, using the same find-in-enum idiom as `resolveOAuthErrorMessage`.
    - `AuthAudience { Candidate = "candidate", Company = "company" }` goes in `src/lib/enums/auth.ts`.
    - The page passes `initialAudience` (default `Candidate`) and `explicitCallbackPath` to the form. `explicitCallbackPath` is `resolveSafeCallbackPath(callbackURL)` when that isn't the `/dashboard` default, otherwise null.
  - **How the destination is passed:** a new pure helper, `src/lib/helpers/auth/resolve-auth-destinations.ts`, returns `{ newUserPath, returningPath }` from `{ explicitCallbackPath, audience }`. It reads two new constant maps in `src/lib/constants/auth.ts`, typed `Record<AuthAudience, AppRoute>`.

    | Audience | Email sign-up redirect / GitHub `newUserCallbackURL` | GitHub `callbackURL` / signed-in bounce |
    |---|---|---|
    | Candidate | `/dashboard` | `/dashboard` |
    | Company | `/org/new` | `/org` |
    | Any, with an explicit `callbackURL` | that path | that path |

    The paths are used like this:
    - `requestSession`'s success branch already calls `router.replace(callbackPath)`. In sign-up mode it receives `newUserPath`.
    - `GithubAuthButton` already takes separate `callbackUrl` and `newUserCallbackUrl` props. Today both get `callbackPath` (`auth-terminal-flow.tsx`); now they get `returningPath` and `newUserPath`.
    - Its `errorCallbackUrl` comes from a new `src/lib/helpers/auth/build-signup-href.ts` built on `buildAuthRouteHref`, e.g. `/signup?callbackURL=…&as=company`. That shape passes Better Auth's relative-path check (`trusted-origins.mjs`).
    - The page calls `redirectSignedInUser` with `explicitCallbackPath` when there is one, otherwise with the `returningPath` for the `?as=` audience. With no `?as=` it passes nothing and keeps today's `/dashboard`.
    - Toggling the audience recomputes all of these in the browser. No URL sync is needed, because the error URL is built from the current choice.
  - **No server or service change:**
    - `src/server/auth.ts`, `auth-config.ts`, `auth-hooks.ts`, `src/middleware.ts` and `request-sign-in-link.ts` are untouched.
    - `buildAuthRouteHref` keeps its signature. The service calls it, so the new helper wraps it rather than widening its input.
    - `/org/new` and `/org` are safe callback paths under the existing pattern.
    - The email sign-up session is set before the redirect, since there is no email verification in `auth-config.ts`.
    - `authDatabaseHooks` still runs `ensureCandidateProfile` for every new user, company sign-ups included. The profile starts with `isSearchable = false`, so nothing becomes visible.
  - **Constants and new shared components:**
    - "Work email" and the password hint are copy constants.
    - New shared components, since sign-up and the landing page both use them: `ExampleProfileCard` (static `generateContributionGraph` strip, repos, resume line, verdicts) and `ExampleSearchCard`, in `src/shared-components/`. Their verdicts follow ruling 2: `ExampleProfileCard` is the candidate's own view, so it keeps green / gray / red (`Partly corroborated` gray); `ExampleSearchCard` is the company view, so its verdicts are neutral, using `CandidateVerdictBadge` and `CLAIM_VERDICT_LABELS` like the rest of company search. Also `SignupNextSteps` and the preview pane, which are local to `(auth)/components/`.
  - **Tests:** unit tests for `resolveAuthAudience`, `resolveAuthDestinations` (the table above) and `buildSignupHref`.
- **Later:**
  - **Stored account role:** would need a schema column (storyboard notes already defer it to product review).
  - **Skipping `ensureCandidateProfile` for company sign-ups:** needs that role and a hook change.

### Bugs closed
UI-005 (shared with `/login`); UI-008 and UI-009 are closed by the landing slice using this param.

### QA
Setup: signed-out browser; GitHub account C with no recruit-me account; GitHub account B already signed up; account D (company) that already owns a workspace; a pending invitation `/org/invitations/<id>` addressed to a fresh email E.
1. [ ] Open `/signup` → "I'm looking for work" preselected; candidate lines; GitHub first; Name, Email address, Password with hint; "Create account"; candidate next steps; profile preview on wide screens.
2. [ ] Open `/signup?as=company` → "I'm hiring" preselected; company lines; email fields first with "Work email"; GitHub last; company next steps; workspace preview.
3. [ ] Open `/signup?as=nonsense` → candidate preselected, no error.
4. [ ] Toggle between the two → lines restart, field order, labels, next steps and preview swap; typed values stay in the fields.
5. [ ] Submit with a 5-character password → inline "Use at least 8 characters"; nothing sent.
6. [ ] Sign up with an email that already has an account → red `AlertBanner` with Better Auth's message; fields keep values.
7. [ ] `?as=candidate`, email sign-up with a fresh email → "Creating account…", lands on `/dashboard`.
8. [ ] `?as=company`, email sign-up with a fresh email → lands on `/org/new`.
9. [ ] `?as=candidate`, "Sign up with GitHub" as C → lands on `/dashboard`.
10. [ ] Sign out, then `?as=company`, "Sign up with GitHub" with a second GitHub account that has no recruit-me account → lands on `/org/new`.
11. [ ] `?as=company`, "Sign up with GitHub" as B (existing) → lands on `/org`, which forwards to `/org/new` (B has no workspace).
12. [ ] `?as=company`, GitHub as D → lands on D's workspace via `/org`.
13. [ ] Toggle from candidate to company on `/signup` (no param), then GitHub sign-up with a new account → lands on `/org/new` (choice, not URL, decides).
14. [ ] `?as=company`, start GitHub and cancel → returns to `/signup?as=company&error=access_denied` with "I'm hiring" still selected, the red `AlertBanner` and "Try GitHub again".
15. [ ] Signed in as a candidate, open `/signup` → redirected to `/dashboard`; open `/signup?as=company` → redirected to `/org`; open `/signup?as=company&callbackURL=/dashboard/resume` → redirected to `/dashboard/resume`.
16. [ ] Signed out, open `/org/invitations/<id>` → `/login?callbackURL=…`; click "start hiring" → `/signup?as=company&callbackURL=…`; email sign-up as E → lands on the invitation page, not `/org/new`.
17. [ ] Same flow with "Find work" and GitHub sign-up → lands on the invitation page, not `/dashboard`.
18. [ ] Same for `/org/join/<token>` with email sign-up → lands on the join page.
19. [ ] "Already have an account? Sign in" from `/signup?callbackURL=/org/join/<token>` → `/login?callbackURL=%2Forg%2Fjoin%2F<token>`.
20. [ ] The new user from steps 7–8 has a candidate profile row that is not searchable (unchanged behaviour).
21. [ ] Reduced motion on → the first line of the selected audience shows static; switching audience shows that side's first line static.
22. [ ] 375 px viewport → preview pane hidden, card and next steps stack.
23. [ ] Both themes checked; keyboard focus visible on every control (audience toggle reachable and operable with arrow/Space, GitHub, fields, submit, links); no console errors.

---

## 404 — Not found (`src/app/not-found.tsx`)

### Today
A bare `<main>` with "Not found" and "This page does not exist.", no links, no mark. It renders for unmatched URLs and for every `notFound()` without a nearer boundary. That includes `requireWorkspace` in `src/server/organizations.ts` (unknown slug, or signed in but not a member) and the lead, pipeline, closed-leads, pipeline-settings, brief, assessment and session-events detail panels. There are no nested `not-found.tsx` files.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| — | — | — | None today; none added (stays static, no `getUser`, so it doesn't become dynamic) |

### Target
Kit patterns, no frame.
- An `EntryFrame` column: mark (links to `/`), theme toggle, a muted mono "404", heading "Page not found", and the text "This page doesn't exist, or you don't have access to it." Non-members land here, so the copy must not claim the page is missing.
- A primary "Go home" (`/`) and two `outline` links: "Your profile" (`/dashboard`) and "Your workspaces" (`/org`). Signed-out readers following either are sent through `/login` with the `callbackURL` preserved, by the existing middleware.
- `metadata.title` "Page not found · recruit-me".

### Changes
- **UI work:** rewrite `src/app/not-found.tsx` on `EntryFrame` with kit buttons. The mark replaces nothing (no mark today).
- **Later:** none.

### Bugs closed
none

### QA
Setup: a signed-out browser; a company account that is a member of workspace X but not of workspace Y.
1. [ ] Open `/does-not-exist` signed out → 404 column with mark, heading, copy, three links, theme toggle.
2. [ ] "Go home" → `/`. "Your profile" signed out → `/login?callbackURL=%2Fdashboard`. "Your workspaces" signed out → `/login?callbackURL=%2Forg`.
3. [ ] Signed in, open `/org/no-such-slug` → the same 404.
4. [ ] Signed in, open `/org/<Y-slug>` → the same 404 (non-member).
5. [ ] Signed in as a member of X, open `/org/<X-slug>/leads/<random-uuid>` and `/org/<X-slug>/pipelines/<random-uuid>` → the same 404.
6. [ ] Signed in, "Your workspaces" → X; "Your profile" → `/dashboard`.
7. [ ] Response status is 404 for step 1.
8. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/org` — Workspace entry redirect

### Today
`src/app/org/page.tsx` renders `WorkspaceEntryRedirect`, which never paints:
- `requireUser()` first.
- No memberships → `/org/new`.
- Otherwise → the oldest workspace's `/org/[slug]`.
- With a `?github=<outcome>` param (`GITHUB_CONNECT_PARAM`), after a GitHub App install → that workspace's settings with the outcome appended.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| Middleware cookie gate → `/login?callbackURL=/org` | redirect | `src/middleware.ts` | Kept |
| `requireUser` → `getUser` | RSC read | `src/server/auth.ts` | Kept |
| `listUserOrganizations` | RSC read | `src/server/services/organizations/list-user-organizations.ts` | Kept |
| → `/org/new`, `/org/[slug]`, `/org/[slug]/settings?github=…` | redirect | `workspace-entry-redirect.tsx` | Kept |

### Target
No UI. It remains a redirect. It now also serves as the company sign-up `callbackURL` for returning GitHub users (see `/signup`).

### Changes
- **UI work:** none. Listed so its behaviour is regression-tested alongside the pages that now send people to it.
- **Later:** none.

### Bugs closed
none

### QA
Setup: account with no workspaces; account in two workspaces (know which was joined first); a GitHub App install you can complete or cancel.
1. [ ] Signed out, open `/org` → `/login?callbackURL=%2Forg`; sign in → back through `/org` to the right destination.
2. [ ] No workspaces → `/org/new`.
3. [ ] Two workspaces → the oldest membership's `/org/[slug]`, every time.
4. [ ] Complete or cancel a GitHub App install that returns to `/org?github=<outcome>` → first workspace's settings with the outcome message shown.
5. [ ] Company sign-up with an existing GitHub account (see `/signup` QA 11–12) passes through `/org` correctly.
6. [ ] No flash of rendered content; no console errors. (No themed UI or focusable controls to check.)

---

## `/org/new` — Create workspace

### Today
`page.tsx` → `CreateWorkspacePanel` (server, `requireUser()`) → `OrgEntryFrame` (a centred `Card`, with a `GithubLogo` mark linking to `/dashboard`) → `CreateWorkspaceForm` (client).
- The form is a name input with a live `/org/<slug>` preview (`toOrganizationSlug`) and "Create workspace".
- The button is disabled while submitting or while the slug is empty.
- An error shows as an `Alert`.
- Success runs `router.push(buildOrgRoute({ slug }))` + `refresh`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| Middleware cookie gate | redirect | `src/middleware.ts` | Kept |
| `requireUser` | RSC read | `create-workspace-panel.tsx` | Kept |
| `createWorkspace` → `createOrganization` | server action | `src/app/org/actions.ts` | Kept |
| Success → `/org/[slug]` | redirect | `create-workspace-form.tsx` | Kept |

### Target
Kit patterns in an `EntryFrame` column, the same as sign-in.
- Mark linking to `/`, theme toggle, heading "Create a workspace", and the existing description as muted text.
- **Card:** a labelled "Workspace name" input, the slug preview in mono under it, a red `AlertBanner` for errors, and a full-width primary "Create workspace" ("Creating…" while pending).

### Changes
- **UI work:**
  - Replace `OrgEntryFrame` with `EntryFrame` and restyle the form with kit inputs and an `AlertBanner`. The form logic is unchanged.
  - Delete `src/app/org/components/org-entry-frame.tsx` once the three pages are moved.
  - The mark stops being `GithubLogo` and stops linking to `/dashboard`.
- **Later:** none.

### Bugs closed
none (the `GithubLogo` mark here is the UI-006 pattern, fixed in passing)

### QA
Setup: a signed-in account with no workspace; a second account that already owns a workspace named "Acme Robotics".
1. [ ] Signed out, open `/org/new` → `/login?callbackURL=%2Forg%2Fnew`; sign in → back on `/org/new`.
2. [ ] Page shows mark, theme toggle, heading, description, name input focused, preview `/org/…`, "Create workspace" disabled.
3. [ ] Type "Acme Robotics" → preview `/org/acme-robotics`, button enabled; type only punctuation → preview `…`, button disabled.
4. [ ] Input stops at `ORGANIZATION_NAME_MAX_CHARACTERS`.
5. [ ] Submit → "Creating…", button disabled, then lands on `/org/<slug>` with the new workspace in the switcher.
6. [ ] Create a second "Acme Robotics" → lands on a de-duplicated slug (existing `resolveUniqueOrganizationSlug` behaviour).
7. [ ] Make the action fail (e.g. database unreachable) → red `AlertBanner` with the action's message, button re-enabled, no navigation.
8. [ ] Mark → `/`.
9. [ ] Both themes checked; keyboard focus visible on every control; Enter submits; no console errors.

---

## `/org/join/[token]` — Open join link

### Today
`page.tsx` → `JoinLinkPanel` (server): `requireUser()`, `findJoinLinkPreview`, then `findOrganizationMember`. It renders one of three `OrgEntryFrame` states:
- **Invalid:** "This link is no longer valid" + "Back to your profile".
- **Already a member:** "You are already in X" + "Open workspace".
- **Open:** "Join X", naming the role and the signed-in email, with `JoinWorkspaceForm` ("Join workspace" / "Joining…", an error `Alert`, success → `/org/[slug]`).

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| Middleware cookie gate → `/login?callbackURL=/org/join/<token>` | redirect | `src/middleware.ts` | Kept |
| `requireUser` | RSC read | `join-link-panel.tsx` | Kept |
| `findJoinLinkPreview` | RSC read | `src/server/services/organizations/find-join-link-preview.ts` | Kept |
| `findOrganizationMember` | RSC read | `src/server/services/organizations/find-organization-member.ts` | Kept |
| `joinWorkspace` → `acceptJoinLink` | server action | `src/app/org/actions.ts` | Kept |
| Success → `/org/[slug]` | redirect | `join-workspace-form.tsx` | Kept |

### Target
Kit patterns in an `EntryFrame` column.
- **Open state:**
  - heading "Join <workspace>"
  - a card with a gray status label for the role (`ORGANIZATION_ROLE_LABELS`)
  - "Signed in as <email>" in muted text
  - a red `AlertBanner` on error
  - a full-width primary "Join workspace"
- **Invalid:** the kit empty-state treatment with the existing copy and an outline "Back to your profile".
- **Already a member:** the existing copy with a primary "Open workspace".

### Changes
- **UI work:** `JoinLinkPanel` renders into `EntryFrame`, and `JoinWorkspaceForm` uses kit `AlertBanner` and buttons. State resolution and copy are unchanged.
- **Later:** none.

### Bugs closed
none

### QA
Setup: an open join link for workspace X (member role); a revoked or expired link; account A not in X; account M already in X; a signed-out browser.
1. [ ] Signed out, open the link → `/login?callbackURL=%2Forg%2Fjoin%2F<token>`; sign in → back on the join page. Repeat through `/signup?as=candidate` → same (see `/signup` QA 18).
2. [ ] As A → "Join X", role label, "Signed in as <A's email>", "Join workspace".
3. [ ] Click "Join workspace" → "Joining…", disabled, then lands on `/org/<X-slug>`.
4. [ ] Open the link again as A → "You are already in X" + "Open workspace" → `/org/<X-slug>`.
5. [ ] As M → the already-member state directly.
6. [ ] Revoked/expired link → "This link is no longer valid" + "Back to your profile" → `/dashboard`.
7. [ ] Make the join fail (revoke the link in another tab, then click Join) → red `AlertBanner` with the action's message; button re-enabled; no navigation.
8. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/org/invitations/[invitationId]` — Email-bound invitation

### Today
`page.tsx` → `InvitationPanel` (server): `requireUser()`, `findInvitationPreview`, then `findOrganizationMember`. `resolveInvitationPageState` picks one state in priority order: Missing → AlreadyMember → Answered → Expired → EmailMismatch → Open. Each renders an `OrgEntryFrame`:
- **Open:** `InvitationResponseForm` with "Accept" (→ `/org/[slug]`) and "Decline" (→ `/dashboard`), shared pending state and an error `Alert`.
- **Terminal states:** each shows one "Back to your profile" or "Open workspace" button.
- **EmailMismatch:** names both addresses but offers no way to sign out.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| Middleware cookie gate → `/login?callbackURL=/org/invitations/<id>` | redirect | `src/middleware.ts` | Kept |
| `requireUser` | RSC read | `invitation-panel.tsx` | Kept |
| `findInvitationPreview` | RSC read | `src/server/services/organizations/find-invitation-preview.ts` | Kept |
| `findOrganizationMember` | RSC read | `src/server/services/organizations/find-organization-member.ts` | Kept |
| `acceptWorkspaceInvitation` → `auth.api.acceptInvitation` | server action | `src/app/org/actions.ts` | Kept |
| `declineWorkspaceInvitation` → `auth.api.rejectInvitation` | server action | `src/app/org/actions.ts` | Kept |
| Accept → `/org/[slug]`; Decline → `/dashboard` | redirect | `invitation-response-form.tsx` | Kept |
| `signOut` then → `/login?callbackURL=/org/invitations/<id>` | Better Auth client | `src/lib/auth-client.ts` (already used by `SignOutButton`) | Added on EmailMismatch only, if the decision is accepted |

### Target
Kit patterns in an `EntryFrame` column.
- **Open:** heading "Join <workspace>", a card with "<inviter> invited you as <role>" (role as a gray label), a red `AlertBanner` on error, and a primary "Accept" beside a ghost "Decline".
- **Missing, Answered, Expired:** the empty-state treatment with the existing copy (Answered interpolates the status and inviter) and an outline "Back to your profile".
- **AlreadyMember:** a primary "Open workspace".
- **EmailMismatch:** an amber `AlertBanner` naming the invited address and the signed-in address, a primary "Sign out and switch account", and an outline "Back to your profile".

### Changes
- **UI work:**
  - `InvitationPanel` renders into `EntryFrame`, and `InvitationResponseForm` uses kit `AlertBanner` and buttons. `resolveInvitationPageState`, its order and all copy are unchanged.
  - A new local client component, `invitation-switch-account-button.tsx`, calls `signOut`, then `router.replace(buildAuthRouteHref({ route: AppRoute.Login, callbackPath }))` and `router.refresh()`, where `callbackPath` is the invitation path.
- **Later:** none.

### Bugs closed
none

### QA
Setup: workspace X with an owner O; pending invitation I1 to account A's email for X; a pending invitation I2 to A for a second workspace Z; invitation I3 to an email with no account; an invitation whose `expiresAt` has passed; an already-declined invitation; account B (different email); a signed-out browser.
1. [ ] Signed out, open I1 → `/login?callbackURL=%2Forg%2Finvitations%2F<I1>`; sign in as A → back on I1.
2. [ ] Open I1 as A → "Join X", "<O's name> invited you as <role>", "Accept", "Decline".
3. [ ] "Accept" → both buttons disabled while pending, then lands on `/org/<X-slug>`.
4. [ ] Open I1 again as A → "You are already in X" + "Open workspace" → `/org/<X-slug>`.
5. [ ] Open I2 as A, click "Decline" → lands on `/dashboard`; open I2 again → "This invitation has already been answered", "It was rejected. Ask <inviter>…", "Back to your profile".
6. [ ] Expired invitation → "This invitation has expired", "Back to your profile" → `/dashboard`.
7. [ ] Random id → "Invitation not found" + "Back to your profile".
8. [ ] Open I1 (pending) as B → EmailMismatch naming A's address and B's address.
9. [ ] Click "Sign out and switch account" → signed out, lands on `/login?callbackURL=%2Forg%2Finvitations%2F<I1>`; sign in as A → back on I1 in the Open state.
10. [ ] Signed out, open I3 → `/login?callbackURL=…`; "start hiring" → sign up with I3's email → lands on I3 in the Open state.
11. [ ] Cause an accept failure (cancel the invitation from O's settings in another tab, then Accept) → red `AlertBanner` with the translated message; buttons re-enabled; no navigation.
12. [ ] Cause a decline failure (cancel the invitation from O's settings in another tab, then click Decline) → red `AlertBanner` with the translated message; both buttons re-enabled; no navigation.
13. [ ] Both themes checked; keyboard focus visible on every control; no console errors.
