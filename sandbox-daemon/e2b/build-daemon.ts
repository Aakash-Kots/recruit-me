import { join } from "node:path";
import packageJson from "../package.json" with { type: "json" };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DAEMON_ROOT = join(import.meta.dir, "..");
const OUT_FILE = join(DAEMON_ROOT, "dist/daemon.js");

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// The commit is what actually identifies a build: the package version only
// moves when the protocol does, and a template can be rebuilt from any commit.
const revision = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], {
  cwd: DAEMON_ROOT,
});
const shortSha = revision.success
  ? new TextDecoder().decode(revision.stdout).trim()
  : "unknown";

const result = await Bun.build({
  entrypoints: [join(DAEMON_ROOT, "index.ts")],
  outdir: join(DAEMON_ROOT, "dist"),
  naming: "daemon.js",
  target: "bun",
  // The one thing that cannot be bundled: `bun-pty` is a `bun:ffi` library that
  // finds its prebuilt `.so` by walking `import.meta.url`, which a bundle moves.
  external: ["bun-pty"],
  // Inlined rather than read at runtime, so the sandbox needs no extra env and
  // a running daemon can always be traced back to the commit that built it.
  define: {
    "process.env.DAEMON_VERSION": JSON.stringify(
      `${packageJson.version}+${shortSha}`,
    ),
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("The sandbox daemon bundle failed to build.");
}

const size = Bun.file(OUT_FILE).size;
console.log(`Built ${OUT_FILE} (${Math.round(size / 1024)} KB).`);
