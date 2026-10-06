import { join } from "node:path";
import { defaultBuildLogger, Template } from "e2b";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEMPLATE_NAME = process.env.E2B_WORKBENCH_TEMPLATE_ID;

const DAEMON_BUNDLE_PATH = join(import.meta.dir, "../dist/daemon.js");

// Read rather than copied: the repo-root file sits outside `fileContextPath`,
// and bun honours it locally, so one file pins the dev shell and the image.
const BUN_VERSION_PATH = join(import.meta.dir, "../../.bun-version");

// Where the bundle lands, and the `node_modules` root every artifact it cannot
// inline resolves against.
const DAEMON_INSTALL_DIR = "/home/user/daemon";

// `bun-pty` cannot be bundled because `node-pty` cannot work under bun:
// `new net.Socket({ fd })` cannot read an existing fd, which is exactly how it
// reads the pty master.
const BUN_PTY_VERSION = "0.4.10";
const BUN_PTY_LIB = `${DAEMON_INSTALL_DIR}/node_modules/bun-pty/rust-pty/target/release/librust_pty.so`;

// The image runs on Bun, but a candidate's repo whose `dev` script shells out to
// `node`/`npm` needs a real Node; pinned to one LTS tarball for a reproducible
// image, the same reason bun is pinned rather than installed from a repo.
const NODE_VERSION = "22.20.0";

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// This package has no env of its own; `build:template` points bun at the app's
// root `.env`, which is where both E2B variables already live.
if (TEMPLATE_NAME === undefined || TEMPLATE_NAME === "") {
  throw new Error(
    "E2B_WORKBENCH_TEMPLATE_ID must be set in the repository root .env.",
  );
}

if (!(await Bun.file(DAEMON_BUNDLE_PATH).exists())) {
  throw new Error("Run `bun run build` before building the template.");
}

const bunVersion = (await Bun.file(BUN_VERSION_PATH).text()).trim();
if (bunVersion === "") {
  throw new Error("The repository root .bun-version must name a bun release.");
}

// No start command: the web app starts the daemon with the per-sandbox secrets,
// and copy sources resolve against this file's own directory unless told otherwise.
const template = Template({ fileContextPath: join(import.meta.dir, "..") })
  .fromBaseImage()
  // `xz-utils` unpacks the Node tarball; `git`/`curl` are the daemon's own needs.
  .aptInstall(["git", "curl", "xz-utils"])
  // Extracted into `/usr/local` as root so `node`/`npm`/`corepack` land on the
  // base PATH every shell inherits, then corepack shims a repo's pnpm/yarn.
  .runCmd(
    `curl -fsSL https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1`,
    { user: "root" },
  )
  .runCmd("corepack enable", { user: "root" })
  // Nothing in a sandbox can answer a credential prompt, so git must fail
  // instead of hanging when the helper returns nothing.
  .setEnvs({ GIT_TERMINAL_PROMPT: "0" })
  // On PATH under its git-mandated name, so `credential.helper=workbench` in
  // the candidate's global config resolves to it.
  .copy("e2b/git-credential-workbench", "/usr/local/bin/", {
    user: "root",
    mode: 0o755,
  })
  .setUser("user")
  .setWorkdir("/home/user")
  // Pinned to the version the FFI library is built against, since a bun that
  // disagrees with the prebuilt `.so` fails at `dlopen` and nowhere earlier.
  .runCmd(`curl -fsSL https://bun.sh/install | bash -s "bun-v${bunVersion}"`)
  // Created before the copies so the daemon owns its own directories rather
  // than inheriting the root-owned ones an implicit COPY would leave behind.
  .runCmd("mkdir -p /home/user/daemon /home/user/.workbench")
  // Installed in the image rather than bundled, so each arch-gated prebuilt is
  // fetched by construction instead of by whatever machine built the template.
  // The manifest is seeded first because the bundle is ESM and bun would read
  // a bare `.js` in a directory with no `type` as CommonJS.
  .runCmd(
    `cd ${DAEMON_INSTALL_DIR} && printf '{"type":"module"}' > package.json && /home/user/.bun/bin/bun add --exact bun-pty@${BUN_PTY_VERSION}`,
  )
  // Short-circuits the library's `import.meta.url` walk for the `.so`, which is
  // exactly the resolution a bundled daemon breaks.
  .setEnvs({ BUN_PTY_LIB })
  // The daemon bundle plus the one package a `bun:ffi` library cannot be
  // bundled into: everything else the daemon shares with the app is inlined.
  .copy("dist/daemon.js", "/home/user/daemon/", { user: "user" });

const build = await Template.build(template, TEMPLATE_NAME, {
  cpuCount: 2,
  memoryMB: 2048,
  onBuildLogs: defaultBuildLogger(),
});

console.log(`Built template ${build.name} (${build.templateId}).`);
