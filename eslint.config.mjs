import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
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
      // Every tour shares one look and motion (gliding spotlight, fade-out),
      // so react-joyride is only ever used through GuidedTour.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react-joyride",
              message:
                "Build tours with GuidedTour from @/shared-components/guided-tour.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/shared-components/guided-tour.tsx"],
    rules: { "no-restricted-imports": "off" },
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
