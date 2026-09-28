import { join } from "node:path";
import { defaultBuildLogger, Template } from "e2b";
import {
  CODE_REVIEW_ROOT,
  CODE_REVIEW_RUNNER_ROOT,
  CODE_REVIEW_SLOT_USERS,
} from "@/lib/constants/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunnerManifest = {
  dependencies: Record<string, string>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEMPLATE_NAME = process.env.E2B_REVIEWER_TEMPLATE_ID;

const RUNNER_BUNDLE_PATH = join(import.meta.dir, "../dist/runner.js");

// Read rather than copied: the repo-root file sits outside `fileContextPath`,
// and bun honours it locally, so one file pins the dev shell and the image.
const BUN_VERSION_PATH = join(import.meta.dir, "../../.bun-version");

const RUNNER_MANIFEST_PATH = join(import.meta.dir, "../package.json");

// The SDK and the CLI release in lockstep, so the binary is pinned off the SDK
// the runner bundles rather than listed as a dependency a macOS check would fetch.
const OPENCODE_SDK_PACKAGE = "@opencode-ai/sdk";
const OPENCODE_CLI_PACKAGE = "opencode-ai";

// `opencode-ai`'s postinstall runs under node to swap its stub for the native
// binary; pinned to the workbench image's LTS tarball.
const NODE_VERSION = "22.20.0";

const BUN_BIN = `${CODE_REVIEW_RUNNER_ROOT}/bun/bin/bun`;

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// This package has no env of its own; `build:template` points bun at the app's
// root `.env`, which is where both E2B variables already live.
if (TEMPLATE_NAME === undefined || TEMPLATE_NAME === "") {
  throw new Error("E2B_REVIEWER_TEMPLATE_ID must be set in the repository root .env.");
}

if (!(await Bun.file(RUNNER_BUNDLE_PATH).exists())) {
  throw new Error("Run `bun run build` before building the template.");
}

const bunVersion = (await Bun.file(BUN_VERSION_PATH).text()).trim();
if (bunVersion === "") {
  throw new Error("The repository root .bun-version must name a bun release.");
}

const manifest = (await Bun.file(RUNNER_MANIFEST_PATH).json()) as RunnerManifest;
const opencodeVersion = manifest.dependencies[OPENCODE_SDK_PACKAGE];
if (opencodeVersion === undefined || !/^\d+\.\d+\.\d+$/.test(opencodeVersion)) {
  throw new Error(`reviewer-runner/package.json must pin ${OPENCODE_SDK_PACKAGE} exactly.`);
}

// Everything runs as root: the slot users own only their own `/review/<n>`, which
// the server creates per review, and the rest of the image stays read-only to them.
const template = Template({ fileContextPath: join(import.meta.dir, "..") })
  .fromBaseImage()
  // `ripgrep` on PATH stops OpenCode downloading its own copy on every slot.
  .aptInstall(["git", "curl", "xz-utils", "sudo", "ripgrep"])
  .runCmd(
    `curl -fsSL https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1`,
    { user: "root" },
  )
  // Nothing in a review VM can answer a credential prompt, so a lazy blob fetch
  // after the clone's auth is gone must fail instead of hanging.
  .setEnvs({ GIT_TERMINAL_PROMPT: "0" })
  .runCmd(
    CODE_REVIEW_SLOT_USERS.map((user) => `useradd -m -s /bin/bash ${user}`).join(" && "),
    { user: "root" },
  )
  .runCmd(
    `mkdir -p ${CODE_REVIEW_ROOT} ${CODE_REVIEW_RUNNER_ROOT} && chmod 755 ${CODE_REVIEW_ROOT} ${CODE_REVIEW_RUNNER_ROOT}`,
    { user: "root" },
  )
  .runCmd(
    `curl -fsSL https://bun.sh/install | BUN_INSTALL=${CODE_REVIEW_RUNNER_ROOT}/bun bash -s "bun-v${bunVersion}"`,
    { user: "root" },
  )
  // Installed in the image so the os/cpu-gated linux binary is fetched here, and
  // trusted so bun runs the postinstall that swaps the stub for it. The manifest is
  // seeded first because the bundle is ESM and bun would read a bare `.js` as CommonJS.
  .runCmd(
    `cd ${CODE_REVIEW_RUNNER_ROOT} && printf '{"type":"module"}' > package.json && ${BUN_BIN} add --exact --trust ${OPENCODE_CLI_PACKAGE}@${opencodeVersion}`,
    { user: "root" },
  )
  // The SDK spawns `opencode` from PATH, and sudo's secure_path keeps /usr/local/bin.
  .runCmd(
    `ln -sf ${CODE_REVIEW_RUNNER_ROOT}/node_modules/.bin/opencode /usr/local/bin/opencode && opencode --version`,
    { user: "root" },
  )
  .copy("dist/runner.js", `${CODE_REVIEW_RUNNER_ROOT}/`, { user: "root", mode: 0o644 })
  .copy("e2b/clone.sh", `${CODE_REVIEW_RUNNER_ROOT}/`, { user: "root", mode: 0o755 });

// No start command: the server clones and launches each slot with its own secrets.
const build = await Template.build(template, TEMPLATE_NAME, {
  cpuCount: 2,
  memoryMB: 4096,
  onBuildLogs: defaultBuildLogger(),
});

console.log(`Built template ${build.name} (${build.templateId}).`);
