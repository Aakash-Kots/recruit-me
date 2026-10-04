import { describe, expect, test } from "vitest";
import { CAPTURE_VERIFICATION_PROGRAMS } from "@/lib/constants/capture";
import { VerificationCategory } from "@/lib/enums/capture";
import { toVerificationCategory } from "@/lib/helpers/capture-projector/to-verification-category";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toVerificationCategory", () => {
  test.each(Object.entries(CAPTURE_VERIFICATION_PROGRAMS))(
    "`bun run %s` is a %s check",
    (program, category) => {
      expect(toVerificationCategory(`bun run ${program}`)).toBe(category);
    },
  );

  test.each([
    ["FOO=1 bun run test:unit", VerificationCategory.Test],
    ["cd x && npx vitest", VerificationCategory.Test],
    ["cargo test", VerificationCategory.Test],
    ["go vet ./...", VerificationCategory.Lint],
    ["python -m pytest", VerificationCategory.Test],
    ["uv run pytest -q", VerificationCategory.Test],
    ["npm test", VerificationCategory.Test],
    ["pnpm --silent lint", VerificationCategory.Lint],
    ["make build", VerificationCategory.Build],
    ["./node_modules/.bin/tsc --noEmit", VerificationCategory.Typecheck],
    ["bunx tsc --noEmit | tail -5", VerificationCategory.Typecheck],
  ])("`%s` is a %s check", (command, category) => {
    expect(toVerificationCategory(command)).toBe(category);
  });

  test.each(["ls tests/", "cat build.log", "grep -r test", "bun run dev", ""])(
    "`%s` runs no check",
    (command) => {
      expect(toVerificationCategory(command)).toBeNull();
    },
  );
});
