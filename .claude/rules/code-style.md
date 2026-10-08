---
paths:
  - "**/*.{ts,tsx,js,jsx,mts,cts}"
---

# Code Style Rules

## Enums

- **Enums everywhere — no exceptions** — never use magic strings or string-literal unions for domain values, anywhere: types, parameters, return types, state, comparisons, and DB writes. Always use a TypeScript enum from `src/lib/enums/<domain>.ts`. If a new domain value is needed, add it to the enum first.
- **Enums live in enum files, never type files** — shared domain enums belong in `src/lib/enums/<domain>.ts`, not `src/lib/types/<domain>.ts`. Types and only types belong in the types file.
- **DB-backed enums need BOTH a `pgEnum` and a matching TS enum, kept in sync** — declare two copies that must always match: a `pgEnum` with an inline string-literal array in `src/server/db/schema.ts` (what `bun run db:generate` reads), AND a TypeScript enum in `src/lib/enums/<domain>.ts` (what app code references — never a string-literal union, since `src/lib/` must not import `schema.ts`). Two copies are expected; they must NEVER drift. Edit both in the same change with identical string values.
- **Enums in their own section** — enum declarations live in a dedicated `Enums` section, before `Types`.

## Types

- **Types in their own section** — bounded by the section divider. Never declare types inline in Helpers, Sub-components, or Component sections.
- **`type` over `interface`** — use `type` for all object shapes, props, unions, intersections. Reserve `interface` only for class contracts (`implements`).
- **No inline object types for inputs or outputs** — every object function parameter and return type uses a named type, never an inline `{ ... }` literal.
- **No duplicate type definitions** — never re-declare a type that already exists in `src/lib/schemas.ts` or `src/lib/types/`. Import it.
- **No exported types in helper files** — if a helper's input/output type is needed elsewhere, it belongs in `src/lib/types/<domain>.ts`.
- **Typed objects only** — never use `any`.

## Constants

- **Shared constants in `src/lib/constants/`** (Next.js app) or `server/lib/constants/<domain>.ts` (Hono server). File-local constants may live in the file's own Constants section and must not be exported.
- **No `export const` for plain constants outside the constants folders.**
- **Never extract pixel sizing values into constants** — CSS sizing strings are presentational and must be inlined. Constants are for configuration: counts, limits, keys, timeouts.
- Never extract `process.env` keys into constants — use direct `process.env.SOME_VAR` (or, preferably, the typed `env` from `src/env.ts`).

## Comments

Write comments for the WHY, not the WHAT. A comment earns its place only when it explains something a reader could not derive from the code itself.

### Length rules

- **One sentence for most JSDoc** — if it fits on one line, keep it on one line.
- **Three lines max for function JSDoc** — if you need more, the function is doing too much.
- **Two lines max for inline block comments** — if it needs more, extract a named constant or helper whose name makes the comment unnecessary.
- **No multi-paragraph docstrings.**

### What NOT to comment

- **Don't narrate the code** — if removing the comment wouldn't confuse a reader, don't write it.
- **Don't reference the task, PR, or caller** — "added for X", "used by Y", "fixes #123". These belong in the PR description and rot.
- **Don't re-state the type.**
- **No TODO comments** — implement it or don't commit it.
- **No commented-out code** — git history is the record.

## Naming and Exports

- **Named exports** — prefer `export function` / `export const` over default exports.
- **No barrel files** — no `index.ts` re-exports; import directly from source.
- **Import alias** — use `@/*` (maps to `src/*`).
- **Docstrings** — all exported functions, types, enums, and constants have a JSDoc line.
- **Descriptive names** — a new developer should understand a name without reading the implementation. Prefer `uploadedResumeUrl` over `url`, `handleSubmitProfileForm` over `handleSubmit`. Structural names like `actions.ts` are fine.

## Schemas

- **All Zod schemas live in `src/lib/schemas.ts`** — never define a schema inline in an implementation, worker, or type file.
- **Types derived from schemas** — derive with `z.infer<typeof schema>` alongside the schema; never hand-write a type mirroring a schema.
- **Import schemas, never redefine them.**
- New schema code imports from `zod/v4`.

## Service Patterns

- **Services throw, never return `{ success: false }`** — throw a typed error class with an enum/string code. Error classes live in `src/lib/errors/<domain>.ts`.
- **Service layer organization** — services are folders with individual operation files, not monolithic files. Shared helpers used across a domain's files live in `helpers.ts` within that folder.
- **No dynamic imports (`await import(...)`) in server components or actions** — use static top-level imports. The only acceptable use is lazy-loading heavy services inside `createAuthenticatedAction` handlers.
- **Input objects over positional args** — collapse >3 parameters into a single typed input object.

## Code Quality

- **No duplication** — extract shared logic into `src/lib/` or `src/server/services/`.
- **No simple wrapper functions** — delete functions that only pass through without adding policy, validation, orchestration, or readability.
- **Inline single-line, single-file helpers** — never define a named function whose entire body is one statement used only within the same file. Inline it at the call site.
- **No dead code** — no commented-out code, unused imports, unreachable branches, orphaned types/enums.
- **Discriminated union props over optional props** — when a component operates in distinct modes, model props as a discriminated union on the mode field.
- **Do not edit unrelated parts of a file.**
- **Optimistic UI by default** — see `components.md` → Mutations and Optimistic Updates.

## Helpers and Utilities

Given a helper function, follow this decision tree:

1. **Hono server logic?** (Redis adapters, infra wrappers used by `server/` routes) → `server/lib/helpers/<domain>/<descriptive-name>.ts`
2. **Next.js server-only?** (needs DB, Redis, infra) → `src/server/services/<service>/helpers.ts`
3. **Domain-specific?** (references domain types) → `src/lib/helpers/<domain>/<descriptive-name>.ts`
4. **Generic cross-domain?** (formatters, pure functions) → `src/lib/helpers/common/<descriptive-name>.ts`

- **One file per concept, not per function** — a helper file holds a cohesive family of functions around one concept (`head-line-walk.ts` walks, attributes and orders landed lines; `code-change-patches.ts` orders, reads and splits change patches). Never create a file for a single small function. Before adding a file, look for an existing one in the domain folder that the function belongs with, and add it there.
- **A helper used by one file stays in that file** — keep it private in that file's Helpers section. Only export it and move it out when a second file needs it, and then into the concept file it belongs to, not a new one-function file.
- **Small shared helpers join their family** — a 10–40 line predicate, formatter or lookup (`toCodeChangeTime`, `isPatchReadable`, `toRootTurnId`) goes into the concept file its callers already import from. A standalone single-function file is only for a self-contained primitive with no siblings (`is-sensitive-file-path.ts`).
- **Aim for a handful of files per feature** — a new feature folder in `src/lib/helpers/<domain>/` should land as a few concept files (inputs, context/lookups, one file per finder or stage group, the entry point), not dozens. If a folder grows past ~8 files, consolidate before adding more.
- **Several exports share one `Helpers` section** — private helpers sit just above the export that uses them; no per-function sections.
- **No grab-bag `utils.ts` or `helpers.ts`** — every file has a descriptive name matching its contents. The one exception is `src/server/services/<service>/helpers.ts`, scoped by its service folder. Consolidating is not an excuse for a grab bag: the file name must still describe everything in it.
- **`cn()` lives in `src/lib/helpers/common/cn.ts`.**

## Dependencies

- **Prefer established packages over custom implementations** — check whether a well-maintained package already covers a utility before writing it from scratch. Adding a package is almost always safer than a custom implementation, except for genuinely trivial logic.

## File Structure

Every file is divided into named sections using a three-line divider:

```
// /////////////////////////////////////////////
/* Section Name */
// /////////////////////////////////////////////
```

Imports never get a divider. Only include sections present in the file.

### Canonical section order by file type

- **Component** (`*.tsx`): Imports → Enums → Types → Constants → Helpers → Sub-components → Component
- **Service** (`src/server/services/**`): Imports → Enums → Types → Constants → Helpers → Service
- **Action** (`actions.ts`): Imports → Enums → Types → Constants → Helpers → Actions
- **Hono route** (`server/routes/*.ts`): Imports → Enums → Types → Constants → Routes
- **Store** (`src/stores/*.ts`): Imports → Enums → Types → Store
- **Hook** (`use-*.ts`): Imports → Enums → Types → Constants → Hook
