Review the changed files in the current branch against the recruit-me coding conventions. Output a structured list of issues grouped by file, with file:line references.

Get the diff with `git diff main...HEAD`.

## What to check

### Code Style
- Magic strings or string-literal unions instead of enums from `src/lib/enums/<domain>.ts`
- `interface` instead of `type` for object shapes or props
- Inline `{ ... }` object types in function signatures instead of named types
- `any` types
- Constants defined inline instead of in `src/lib/constants/`
- Missing JSDoc on exported functions, types, enums, or constants
- TODO comments or commented-out code, dead code, unused imports
- `{ success: false }` return patterns instead of thrown errors
- Dynamic `await import(...)` in server components or action files
- Barrel file (`index.ts`) re-exports
- Simple wrapper functions or duplicated helper logic

### Components and UI
- Raw `<button>`, `<input>`, `<a>` used inline instead of components
- `lucide-react` or other icon libraries instead of `@phosphor-icons/react`
- Raw Tailwind palette classes (`bg-blue-500`, `text-gray-400`) instead of semantic tokens
- Custom components added to `src/shadcn-components/` (shadcn-only directory)
- Missing `cursor-pointer` on clickable elements

### API and Architecture
- `import "server-only"` in pure service files shared with the Hono server
- Infrastructure clients (DB, Redis, Supabase) instantiated in `src/lib/` instead of `src/server/`
- `src/server/` modules imported from client components
- Hono routes missing `authMiddleware`, using inline Zod schemas, or not returning `{ data }` / `{ error }`
- Server actions not using `createAuthenticatedAction` for standard operations

### Database & Inngest
- Raw SQL instead of the `drizzle-orm` query builder
- Multiple related DB writes without a transaction
- Manually written or edited migration files
- Inline string-literal Inngest event names instead of constants from `src/lib/constants/inngest-events.ts`
- I/O performed directly in a workflow instead of an activity

### Types and Structure
- Enums declared in type files or `Types` sections instead of `src/lib/enums/<domain>.ts` / an `Enums` section
- `Enums` section appearing after `Types`
- Types duplicated from `src/lib/schemas.ts` or `src/lib/types/<domain>.ts`
- Functions with more than 3 positional parameters instead of an input object

## Output format

For each issue:
```
[FILE:LINE] RULE: description of the violation
```

Group by file. At the end, include a summary count by category. Omit categories with no issues.
