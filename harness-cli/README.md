# @recruit-me/cli

The recruit-me command line for candidates. Run it inside your assessment repository to capture your Claude Code sessions on your own machine.

Requires Node 20 or newer.

## Install

Run it without installing:

```sh
npx @recruit-me/cli <command>
```

Or install it once and use the `recruit-me` command:

```sh
npm i -g @recruit-me/cli
recruit-me <command>
```

Bun users can run `bunx @recruit-me/cli <command>`.

## Commands

| Command | What it does |
|---|---|
| `recruit-me connect <push-token>` | Installs Claude Code hooks into `.claude/settings.local.json` in the current clone and stores the push token. Copy the full command from your assessment page. |
| `recruit-me status [--assessment <id>]` | Pushes anything still queued, then prints the queue depth and the result of the last push. |
| `recruit-me disconnect [--assessment <id>]` | Removes the hooks this CLI installed and deletes the stored token. |
| `recruit-me --version` | Prints the CLI version. |

`connect` never overwrites an existing `.claude/settings.local.json`. If you already have one, it prints the hooks for you to merge by hand. The settings file is added to `.git/info/exclude`, so it is never committed.

`--api <origin>` points the CLI at a different recruit-me server. You can also set it with the `RECRUIT_ME_API_URL` environment variable. Most people never need either.

## What capture sends

Once connected, each Claude Code hook (session start and end, prompts, tool use, and turn completion) is mapped on your machine, redacted on your machine, and then pushed to recruit-me. Token usage and intermediate assistant replies are read from the local Claude Code transcript. This is the activity described in the disclosure you accepted on your assessment page. Nothing is captured outside the assessment repository you connected.

If recruit-me is unreachable, events wait in a local queue and are sent on the next hook or `status`. A failed push never blocks your turn.

## Local state

| Path | Contents |
|---|---|
| `~/.config/recruit-me/<assessment-id>.json` | The push token and API origin (mode 0600). Honors `XDG_CONFIG_HOME`. |
| `~/.local/state/recruit-me/<assessment-id>/` | The event queue, session counters, and last push status. Honors `XDG_STATE_HOME`. |
| `.claude/settings.local.json`, `.claude/recruit-me-harness.json` | The hooks and install marker, in your assessment clone. |

`recruit-me disconnect` removes the hooks and the token. To remove everything else, delete the two `recruit-me` directories above.

## Releasing (maintainers)

The package source lives in `harness-cli/` of the recruit-me repository. `.github/workflows/publish-cli.yml` publishes it with npm trusted publishing (GitHub OIDC).

1. Bump `version` in `harness-cli/package.json` and merge the change.
2. Tag the merge commit `cli-v<version>` (for example `cli-v0.1.1`) and push the tag.
3. CI checks that the tag matches the package version, runs `harness:check` with the production API origin baked in (repository variable `RECRUIT_ME_BUILD_API_ORIGIN`), and publishes.

**The very first publish is manual.** npm only lets you attach a trusted publisher to a package that already exists:

```sh
cd harness-cli
CI=true RECRUIT_ME_BUILD_API_ORIGIN=https://<api-origin> npm publish
```

Then open the package on npmjs.com, go to Settings → Trusted publishing, and add the GitHub repository with workflow `publish-cli.yml`.
