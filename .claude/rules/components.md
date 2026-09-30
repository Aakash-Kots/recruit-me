---
paths:
  - "src/**/*.tsx"
  - "src/shared-components/**/*.tsx"
  - "src/shadcn-components/**/*.tsx"
---

# Component and UI Rules

## shadcn/ui

- **shadcn/ui for all UI primitives** — add new components via `bunx shadcn@latest add <component>`. Never re-implement a primitive shadcn provides.
- **`src/shadcn-components/` is for shadcn installs only.** Custom reusable UI components (button variants, pickers) belong in `src/shared-components/`.

## Icons

- **Phosphor Icons only** — use `@phosphor-icons/react`. Never use `lucide-react` or other icon libraries.
- Import like: `import { Plus, MagnifyingGlass } from "@phosphor-icons/react"`.

## Tailwind

- **Semantic tokens only** — `bg-primary`, `text-muted-foreground`, `border-input`, etc. Never raw palette classes (`bg-blue-500`, `text-gray-400`).
- **Rounded and turquoise, not GitHub** — buttons are pills (the `Button` base is `rounded-full`), inputs and menus `rounded-md`, list boxes `rounded-lg`, cards and dialogs `rounded-xl`. `primary` is deep turquoise in light and turquoise-white in dark; green means success status only. Never copy GitHub or Primer styling.
- **`PrimaryCtaButton` for the main action** — a surface's primary call to action (submit, create, confirm, start) uses `PrimaryCtaButton` from `src/shared-components/primary-cta-button.tsx`, not a default-variant `Button`.
- **Email templates are exempt** — `src/server/email/templates/**` renders for email clients, which
  support neither CSS variables nor Tailwind classes. Build from `@react-email/components`
  primitives with inline `style` objects and colours from `EMAIL_THEME`; no shadcn, Phosphor, or
  `cursor-pointer`. Section order, sub-components, and typed props still apply.

## Component Rules

- **Prefer defined components over raw HTML** — use shadcn primitives for standard elements and shared components for styled variants. A raw `<button>` is acceptable only when the element intentionally carries no button design — and it still requires `cursor-pointer`.
- **Pointer cursor on clickable elements** — all clickable UI uses `cursor-pointer`.
- **Discriminated union props over optional props** — when a component operates in distinct modes, model props as a discriminated union on the mode field. Each variant declares exactly the props that mode requires as required.
- **Decompose large components into named sub-components** — when a component renders two or more distinct visual sections, extract each into its own named sub-component. The parent composes sub-components rather than inlining JSX.
- **Sub-components are private by default** — the `/* Sub-components */` section is for internal use. If a sub-component is imported by another file, extract it into its own file.

## File Colocation

- Domain-specific client components live next to their `page.tsx` and `actions.ts` in the route directory.
- If a page has multiple domain components, group them in a `components/` subdirectory within the route.
- `src/shadcn-components/` — shadcn primitives only.
- `src/shared-components/` — shared composed components used by multiple pages only.
- Non-component helper `.ts` files live in `src/lib/helpers/<domain>/`, never in route or `components/` directories.

## State Management

- Zustand stores in `src/stores/`, one store per domain concern (e.g. `profile-store.ts`).
- Keep stores flat; avoid deeply nested state.

## Mutations and Optimistic Updates

- **Optimistic by default** — a user-triggered change shows on screen the instant the user acts, then the server confirms it. Never await the round trip before the UI moves.
- **`useOptimisticAction` from `src/hooks/use-optimistic-action.ts`** — pass the server prop as the base state and `commit({ apply, action })`. It rolls back and toasts on a refused result or a dropped connection, so call sites hold no snapshot, rollback, or `try/catch` of their own.
- **Server props are the base, never a `useState` copy** — `useState(initialItems)` goes stale when the route refreshes. Read the list from the hook's `state`.
- **The action refreshes, the client doesn't** — the action sets `refreshRouter: true` (see `api-conventions.md`), so fresh props arrive in the action's own response. No `router.refresh()` after an action.
- **Controls stay live** — never disable a button or input while the server confirms. `isPending` drives a subtle hint only (a dimmed row, "Saving…" text).
- **Dialogs close on submit** — confirm and settings dialogs close immediately; the optimistic state shows the result.
- **Create-in-list uses a temporary id** — `apply` inserts a row keyed by `crypto.randomUUID()`; the real row replaces it when the refreshed props land. Restore a cleared draft in `onError`.
- **Not optimistic** — auth and OAuth, navigation to a server-generated id, uploads, AI calls, sandbox or repo provisioning, and anything returning a server-minted token or timer. These show immediate pending feedback instead.

## Page Loading Skeletons

- **Every `page.tsx` gets its own `loading.tsx`** — navigation must paint a skeleton instantly, never a frozen or blank screen while the server renders. Adding a page means adding its `loading.tsx` in the same change.
- **Shaped like the page** — mirror the real layout: header title and meta lines, toolbars, list rows (`SkeletonRows`), form fields, sticky footers. A generic block is not enough; the swap to real content should barely shift anything.
- **Markup** — root carries `aria-busy="true"` and a `<span className="sr-only">Loading</span>`; every `Skeleton` is `aria-hidden` with `motion-reduce:animate-none`. When two routes share a layout (create and edit of the same form), share one skeleton component and render it from both `loading.tsx` files.
- **A parent's `loading.tsx` must not cover its child routes** — a boundary wraps every segment below it, so navigating into a child shows the parent's skeleton first. Put a parent page and its `loading.tsx` in a route group (`[id]/(detail)/page.tsx`) so each skeleton covers only its own page.
- **Full-height pages opt in with `data-layout="fill"`** — a page whose footer should rest on the bottom edge (wizards, editors) marks its root, and its skeleton's root, with `data-layout="fill"` and `flex-1`; the app shell then stretches it to the card's full height.

## Guided Tours

- **`GuidedTour` for every tour** — build tours with `GuidedTour` from `src/shared-components/guided-tour.tsx`, never `driver.js` directly (ESLint enforces it; type imports are allowed). It owns the look and motion: driver.js's popover restyled as a Card with Back and Next, a spotlight that glides between steps, and a fade-out on "Got it". Only one tour runs at a time (`guided-tour-store.ts`); a second waits for the slot.
- **Targets are `data-tour` attributes** — a step's `selector` is `[data-tour="<id>"]`, with the id from a `TourTarget`-style enum. Elements that mount conditionally register through `useTourAnchor` (or `<TourAnchor>` from a server component), and a tour runs only once all its targets are mounted. A step whose target only appears after an earlier step's click needs no anchor: each step waits `GUIDED_TOUR_TARGET_WAIT_MS` for its target and is skipped if it never shows.
- **Steps are `GuidedTourStep`s; one `tourId` per run** — a new `tourId` starts a new tour. Each step picks a `GuidedTourAdvance`: `Next` moves on with the button, and a click on its spotlit target ends the tour so the dialog it opens isn't covered; `TargetClick` hides Next, marks the target with a pulsing tap hint (portalled inside it, so the target must be `relative`), and, when the viewer clicks it, fades out until the next step's target has mounted (at least `GUIDED_TOUR_SETTLE_MS`) and fades back in already on it, so the tour can continue into it. Next and Back scroll an off-screen target into view before the spotlight glides to it. A `TargetClick` step never shows Back. `onEnd` fires once per id with a `GuidedTourEndReason`.
- **Tours walk into pages, not dialogs** — Radix dialogs trap focus and treat clicks on the popover and overlay as outside interactions, so a view a tour continues into renders in place (as `EvalInspector` does) rather than in a `Dialog`. Its own keyboard shortcuts stand down while `useGuidedTourStore` has a `runningTourId`.
- **Progress lives in the caller** — `GuidedTour` doesn't remember what was seen; persist that in a zustand `persist` store, as `onboarding-tour-store.ts` does.

## React Patterns

- **Avoid `useEffect` for derived state** — if a value can be computed from props/state, compute it inline or with `useMemo`. Never `useEffect` + `setState` to keep a derived value in sync.
- **Avoid `useEffect` for event-driven side effects** — put the logic in the event handler.
- **Avoid `useEffect` for fetching initial data** — pages are server components; fetch there and pass as props.
- **Legitimate `useEffect` uses** — syncing with a non-React external system (DOM APIs, third-party libraries, subscriptions, timers). If you can't name the external system being synced, the effect is probably wrong.
