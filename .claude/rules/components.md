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

## React Patterns

- **Avoid `useEffect` for derived state** — if a value can be computed from props/state, compute it inline or with `useMemo`. Never `useEffect` + `setState` to keep a derived value in sync.
- **Avoid `useEffect` for event-driven side effects** — put the logic in the event handler.
- **Avoid `useEffect` for fetching initial data** — pages are server components; fetch there and pass as props.
- **Legitimate `useEffect` uses** — syncing with a non-React external system (DOM APIs, third-party libraries, subscriptions, timers). If you can't name the external system being synced, the effect is probably wrong.
