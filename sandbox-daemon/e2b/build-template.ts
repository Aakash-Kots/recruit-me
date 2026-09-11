import { join } from "node:path";
import { defaultBuildLogger, Template } from "e2b";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEMPLATE_NAME = process.env.E2B_WORKBENCH_TEMPLATE_ID;

const DAEMON_BUNDLE_PATH = join(import.meta.dir, "../dist/daemon.js");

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

// No start command: the web app starts the daemon with the per-sandbox secrets,
// and copy sources resolve against this file's own directory unless told otherwise.
const template = Template({ fileContextPath: join(import.meta.dir, "..") })
  .fromBaseImage()
  .aptInstall(["git", "curl"])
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
  .runCmd("curl -fsSL https://bun.sh/install | bash")
  .runCmd("curl -fsSL https://claude.ai/install.sh | bash")
  // Created before the copies so the daemon owns its own directories rather
  // than inheriting the root-owned ones an implicit COPY would leave behind.
  .runCmd("mkdir -p /home/user/daemon /home/user/.workbench")
  // One bundled artifact, so the image carries no node_modules and no sources:
  // everything the daemon shares with the app is already inlined.
  .copy("dist/daemon.js", "/home/user/daemon/", { user: "user" })
  // Installed into each clone's `.git/hooks` by the daemon, which is the only
  // point at which the repository exists.
  .copy("e2b/reference-transaction", "/home/user/.workbench/", {
    user: "user",
    mode: 0o755,
  });

const build = await Template.build(template, TEMPLATE_NAME, {
  cpuCount: 2,
  memoryMB: 2048,
  onBuildLogs: defaultBuildLogger(),
});

console.log(`Built template ${build.name} (${build.templateId}).`);
