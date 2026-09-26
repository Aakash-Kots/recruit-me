# 02 — A publishable, Node-compatible CLI

## Goal

Make `harness-cli/` something a candidate can actually install and run anywhere. After this PR:

- the package is `@recruit-me/cli` with the bin `recruit-me`;
- the bundle runs on plain Node 20+;
- the production API and web origins are baked in at build, so no `--api` flag is needed;
- `recruit-me --version` works;
- there's a README;
- a tag-triggered GitHub Actions workflow publishes it publicly to npm with provenance.

No new commands ship here. `connect`, `hook`, `status` and `disconnect` behave exactly as before.

## Depends on

Nothing in this series. Existing anchors:

- `harness-cli/package.json`
- `harness-cli/build.ts`
- `harness-cli/main.ts`
- `harness-cli/settings/write-hook-settings.ts:59`
- `harness-cli/commands/connect.ts:30,74`
- `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx:116`
- root `package.json` `harness:check`
- `scripts/check.sh`

---

### 1. Rename

The package name changes from `@recruit-me/harness` to `@recruit-me/cli`, and the bin from `recruit-me-harness` to `recruit-me`. Nothing has been published, so there's no backward-compatibility cost. The directory keeps its `harness-cli/` name, so this PR doesn't churn every import path, check script, tsconfig exclude and memory reference. The package name is what candidates see.

These places print or write the old name and are updated:

- `settings/write-hook-settings.ts:59`: the hook command becomes `npx -y @recruit-me/cli hook --assessment ${assessmentId}`. `-y` stops npx from prompting inside a non-interactive hook. The hook stays `async: true`, so npx's resolution time never blocks a turn.
- `commands/connect.ts:30,74`: usage and the disconnect hint.
- `main.ts:84`: usage.
- `build.ts:17`: comment.
- `own-harness-section.tsx:116`: the copyable connect command becomes `npx @recruit-me/cli connect <token>`. `--api` is dropped once the origin is baked in (§3), and still passed in development.
- `docs/plans/own-harness/README.md:99`: the PR index line.

### 2. Node port

Every runtime use of a `Bun.*` API is replaced with a `node:` built-in. The bundle then runs under Node and still runs under Bun.

| Site | Today | After |
|---|---|---|
| `runtime/connection.ts:55`, `runtime/status.ts:30`, `session/session-state.ts:50`, `spool/spool-file.ts:73`, `transcript/read-turn-enrichment.ts:96` | `Bun.file(p).exists()` / `.text()` | `readFile` from `node:fs/promises`, with `ENOENT` → absent |
| `commands/hook.ts:215` | `Bun.stdin.text()` | a new `runtime/read-stdin.ts` that collects `process.stdin` chunks to a string |
| `spool/lock-spool.ts:64` | `Bun.sleep` | `setTimeout` from `node:timers/promises` |

The file-read-or-absent pattern repeats five times, so it's deduplicated into one helper, `runtime/read-text-file.ts`, that returns `string | null`. Tests keep running under `bun test`; `build.ts` stays a Bun script, because it's build tooling and never shipped.

### 3. Build

`build.ts` changes:

- `target: "node"`, `banner: "#!/usr/bin/env node"`, and `naming: "recruit-me.js"`, so the output is `dist/recruit-me.js`.
- The `define` gains two origins alongside the version:
  - `process.env.RECRUIT_ME_API_ORIGIN`, from the build-time env `RECRUIT_ME_BUILD_API_ORIGIN`
  - `process.env.RECRUIT_ME_WEB_ORIGIN`, from the build-time env `RECRUIT_ME_BUILD_WEB_ORIGIN`
- If either build-time value is missing, the build **fails** when `CI=true`. Otherwise it defaults to `http://localhost:4000` / `http://localhost:3000`.

A new `runtime/origins.ts` resolves which origin to use at runtime, in this order:

1. the `--api` / `--web` flag
2. the `RECRUIT_ME_API_URL` / `RECRUIT_ME_WEB_URL` env var, for tunnels and local stacks
3. the baked-in value

`connect` keeps storing the resolved API origin in the connection file, so a stored connection keeps working if the defaults change.

`HARNESS_CLI_VERSION` is renamed to `RECRUIT_ME_CLI_VERSION`. `main.ts` gains `--version` / `-v`, which prints it; today it's defined and never read.

### 4. package.json

```jsonc
{
  "name": "@recruit-me/cli",
  "description": "Submit and capture recruit-me assessments from your terminal.",
  "bin": { "recruit-me": "./dist/recruit-me.js" },
  "files": ["dist", "README.md"],
  "engines": { "node": ">=20" },
  "publishConfig": { "access": "public", "provenance": true },
  "repository": { "type": "git", "url": "git+https://github.com/Aakash-Kots/recruit-me.git", "directory": "harness-cli" },
  "license": "UNLICENSED",
  "scripts": { "prepublishOnly": "bun run build.ts", "...": "unchanged" }
}
```

The repository can stay private. npm provenance requires a public repository, so with a private repo you'd drop `provenance` (see Open questions).

### 5. README

`harness-cli/README.md` is what candidates read on npmjs.com. It covers:

- **Install:** `npx @recruit-me/cli <command>`, or `npm i -g @recruit-me/cli`.
- **Commands**, filled in as 03 and 04 land.
- **What capture sends**, linking to the disclosure the candidate accepted.
- **Where local state lives** (`~/.config/recruit-me`, `~/.local/state/recruit-me`) and how to remove it.

### 6. Checks and release

- **`harness:check`** (root `package.json:19`) appends `&& node dist/recruit-me.js --version`, so every `bun run check` proves the bundle starts under Node.
- **New `.github/workflows/publish-cli.yml`:**
  - trigger: `push` of tags `cli-v*`
  - permissions: `contents: read`, `id-token: write`
  - steps:
    1. `oven-sh/setup-bun` and `actions/setup-node` (registry `https://registry.npmjs.org`)
    2. check that the tag version equals `harness-cli/package.json` `version`
    3. `bun run harness:check` with `CI=true` and the two `RECRUIT_ME_BUILD_*_ORIGIN` values from repository variables
    4. `npm publish` from `harness-cli/`
  - auth is npm trusted publishing (OIDC), falling back to `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`.
- **Release steps** go in the README's maintainer section: bump the version, tag `cli-vX.Y.Z`, push the tag.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `harness-cli/package.json` | rename, bin, engines, publishConfig, metadata, `prepublishOnly` |
| `harness-cli/build.ts` | node target and shebang, `recruit-me.js`, origin + version defines, CI guard |
| `harness-cli/main.ts` | `--version`; usage text |
| `harness-cli/runtime/origins.ts` | **new**: flag > env > baked origin |
| `harness-cli/runtime/read-text-file.ts` | **new**: `node:fs` read-or-null |
| `harness-cli/runtime/read-stdin.ts` | **new**: stdin to string |
| `harness-cli/runtime/connection.ts`, `runtime/status.ts`, `session/session-state.ts`, `spool/spool-file.ts`, `transcript/read-turn-enrichment.ts`, `spool/lock-spool.ts`, `commands/hook.ts` | drop `Bun.*` |
| `harness-cli/commands/connect.ts`, `settings/write-hook-settings.ts` | new package name; origin resolution |
| `harness-cli/README.md` | **new** |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | copyable command |
| `package.json` (root) | `harness:check` runs the bundle under Node |
| `.github/workflows/publish-cli.yml` | **new** |
| `docs/plans/own-harness/README.md` | PR index line |

## Key decisions

- **Node as the runtime floor, not Bun.** The committed-capture path (own-harness 08a) needs neither, and a candidate is much more likely to have Node than Bun. Bun users are unaffected.
- **One inlined bundle with no runtime dependencies.** This is unchanged from own-harness 03: `@/lib` is inlined, so the package never reaches into `../src`.
- **Origins are baked in at build and overridable at runtime.** Candidates never type a URL, and development still points at a tunnel.
- **The directory keeps its name.** Renaming the package is what candidates see; renaming the directory is churn.

## Rejected alternatives

- **Standalone binaries via `bun build --compile`.** No runtime is needed, but it means per-platform artifacts, signing and notarization on macOS, and an install script. Worth revisiting if Node-less candidates turn out to be common.
- **Keeping it Bun-only.** Every candidate would install a second runtime just to submit.
- **An unscoped `recruit-me` package.** The name is likely taken or squattable. A scope also groups future packages.

## Verification

1. `bun run check` passes. `harness:check` now includes `node dist/recruit-me.js --version`.
2. `bun test` in `harness-cli/`: the existing suites pass unchanged after the port. There are new tests for `readTextFile` (present, absent, other errors rethrown), `readStdin`, and `resolveOrigins` precedence.
3. **Manual:**
   1. `cd harness-cli && bun run build.ts && npm pack` produces a tarball containing only `dist/` and `README.md`.
   2. In a scratch directory, `npx ./recruit-me-cli-0.1.0.tgz --version` works under Node.
   3. Against your running stack, connect a clone, run a Claude turn, and confirm the `npx -y @recruit-me/cli hook` hooks still push. This needs the package installed locally or published to a test tag.

## Open questions

- Is the GitHub repository going public? If not, drop `provenance` from `publishConfig`, since npm provenance requires a public source repository.
- Publish pre-releases under an npm dist-tag (`next`) from `cli-v*-rc*` tags?
