import { join } from "node:path";
import { defaultBuildLogger, Template } from "e2b";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEMPLATE_NAME = process.env.E2B_WORKBENCH_TEMPLATE_ID;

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

// No start command: the web app starts the daemon with the per-sandbox secrets,
// and copy sources resolve against this file's own directory unless told otherwise.
const template = Template({ fileContextPath: join(import.meta.dir, "..") })
  .fromBaseImage()
  .aptInstall(["git", "curl"])
  .setUser("user")
  .setWorkdir("/home/user")
  .runCmd("curl -fsSL https://bun.sh/install | bash")
  .runCmd("curl -fsSL https://claude.ai/install.sh | bash")
  // Created before the copy so the daemon owns its own directory rather than
  // inheriting the root-owned one an implicit COPY would leave behind.
  .runCmd("mkdir -p /home/user/daemon")
  // No install step: the daemon's only import is its own version module, and
  // this package's dependencies are the build tooling running right here.
  .copy(["index.ts", "version.ts", "package.json"], "/home/user/daemon/", {
    user: "user",
  });

const build = await Template.build(template, TEMPLATE_NAME, {
  cpuCount: 2,
  memoryMB: 2048,
  onBuildLogs: defaultBuildLogger(),
});

console.log(`Built template ${build.name} (${build.templateId}).`);
