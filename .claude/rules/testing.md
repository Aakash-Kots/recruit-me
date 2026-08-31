---
paths:
  - "tests/**/*"
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "vitest.config.ts"
---

# Testing Rules

## Runner

- **Vitest** is the test runner. Unit tests live in `tests/unit/`. Run with `bun run test` (single run) or `bun run test:watch`.
- Import test primitives from `vitest` (`import { describe, test, expect, vi } from "vitest"`).
- Test files are named `<kebab-subject>.test.ts` and live under `tests/unit/<domain>/`.

## Mocks

- `tests/setup.ts` (registered via `vitest.config.ts` `setupFiles`) globally mocks every infra module with `vi.mock(...)` so no individual test wires up a real DB/Redis/Storage connection.
- Mock modules live in `tests/unit/_mock-*.ts` (the `_` prefix keeps them from being collected as tests). Each exports a `resetXMocks()` for `beforeEach`.

## Exports and Unit Tests

Only export a function if it is consumed by another module in production code. **Unit tests are not a reason to export.** If a function genuinely needs isolated long-term testing, move it to a shared helpers module that is actually imported elsewhere, making the export legitimate.
