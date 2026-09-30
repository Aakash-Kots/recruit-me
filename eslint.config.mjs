import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
      // Setting state inside useEffect is a fundamental React pattern. The
      // react-hooks/set-state-in-effect rule (v7) fires on every legitimate
      // case and offers no actionable guidance. Disable globally rather than
      // littering the codebase with inline eslint-disable comments.
      "react-hooks/set-state-in-effect": "off",
      // Every tour shares one look and motion (gliding spotlight, fade-out)
      // and one running slot, so driver.js is only ever used through
      // GuidedTour. Its types stay importable for the step helpers.
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "driver.js",
              message:
                "Build tours with GuidedTour from @/shared-components/guided-tour.",
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/shared-components/guided-tour.tsx"],
    rules: { "@typescript-eslint/no-restricted-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".worktrees/**",
    // Its own package with its own deps; it never resolves the app's aliases.
    "sandbox-daemon/**",
    "reviewer-runner/**",
    "report/**",
    // Minified pdf.js runtime assets, copied out of node_modules by postinstall.
    "public/pdfjs/**",
  ]),
]);

export default eslintConfig;
