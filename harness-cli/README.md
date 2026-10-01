# @telos/cli

The Telos command line for candidates. It does two things:

- **Assessments:** run it inside your assessment repository to capture your Claude Code sessions on your own machine.
- **Agentic profile:** connect your machine once to upload the Claude Code history of the repositories you choose.

Requires Node 20 or newer.

## Install

Run it without installing:

```sh
npx @telos/cli <command>
```

Or install it once and use the `telos` command:

```sh
npm i -g @telos/cli
telos <command>
```

Bun users can run `bunx @telos/cli <command>`.

## Commands

| Command | What it does |
|---|---|
| `telos connect <push-token>` | Installs Claude Code hooks into `.claude/settings.local.json` in the current clone and stores the push token. Copy the full command from your assessment page. |
| `telos status [--assessment <id>]` | Pushes anything still queued, then prints the queue depth and the result of the last push. |
| `telos disconnect [--assessment <id>]` | Removes the hooks this CLI installed and deletes the stored token. |
| `telos profile connect <token> [--keep-history] [--hooks]` | Connects this machine to your Agentic profile, lets you choose repositories, uploads their history, and offers to turn on live capture. Copy the full command from the Agentic profile page. |
| `telos profile sync [--choose]` | Uploads new sessions in the repositories you included and picks up the choices you made on the page. `--choose` shows the repository checklist again. |
| `telos profile status` | Prints the connection, whether live capture is on, how long Claude Code keeps history, the last upload, and how much is not yet uploaded. |
| `telos profile disconnect` | Revokes this machine, removes the live-capture hooks, and deletes its local profile state. |
| `telos --version` | Prints the CLI version. |

`connect` never overwrites an existing `.claude/settings.local.json`. If you already have one, it prints the hooks for you to merge by hand. The settings file is added to `.git/info/exclude`, so it is never committed.

`--api <origin>` points the CLI at a different Telos server. You can also set it with the `TELOS_API_URL` environment variable. Most people never need either.

## What capture sends

Once connected, each Claude Code hook (session start and end, prompts, tool use, and turn completion) is mapped on your machine, redacted on your machine, and then pushed to Telos. Token usage and intermediate assistant replies are read from the local Claude Code transcript. This is the activity described in the disclosure you accepted on your assessment page. Nothing is captured outside the assessment repository you connected.

If Telos is unreachable, events wait in a local queue and are sent on the next hook or `status`. A failed push never blocks your turn.

## Agentic profile

`telos profile connect` finds every Claude Code transcript under `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`) and groups them by git repository. It then shows a checklist. **Nothing is ticked to start with.** Only the repositories you tick are uploaded. Repositories you leave unticked are never announced, so not even their name leaves your machine. Work repositories may belong to your employer: leave them unticked unless you are allowed to share them. Sessions outside a repository, in your home directory, or in `/tmp` are never uploaded. Neither are assessment repositories, which are captured separately.

Without a terminal, `connect` ticks nothing. Run `telos profile sync --choose` in a terminal to choose.

Transcripts are condensed on your machine before anything is sent.

What is uploaded:

- Prompts (secrets redacted)
- Agent replies (shortened)
- Tool names, file paths, shell commands
- Token usage, model, version
- Session titles
- Project name and git remote

What never leaves your machine:

- Command output and tool results
- File contents (line counts only)
- Pasted images
- The model's private reasoning
- CLAUDE.md and injected context

Claude Code deletes transcripts after 30 days by default. `connect` offers to raise `cleanupPeriodDays` to 365 in `~/.claude/settings.json`, and backs the file up first. `--keep-history` accepts without asking. If the file is not plain JSON, it is left untouched and the line to add is printed.

### Live capture

`connect` then offers to turn on live capture. It adds three hooks (`Stop`, `SubagentStop` and `SessionEnd`) to `~/.claude/settings.json`, beside any hooks you already have, and backs the file up first. `--hooks` accepts without asking. Each hook runs `telos profile hook` in the background after a turn, so it never slows your session.

- In a repository you included, the hook uploads that session's new lines, sub-agents included. After you press **Keep** on a new project, later hooks also upload its older sessions until they have all caught up.
- In a repository you left unticked, the hook sends nothing at all.
- In a repository you have never been asked about, the hook sends only its name and git remote. It shows on the Agentic profile page as "New — review", and nothing from it uploads unless you press **Keep**.

Each hook gives up after 8 seconds and the next one resumes. If your organisation's Claude Code policy allows managed hooks only, `connect` skips the hooks; run `telos profile sync` to upload new sessions instead.

When running the CLI from source, the hooks run this checkout's `main.ts` with Bun. Run `telos profile disconnect` before deleting the checkout.

Uploads resume where they stopped, so an interrupted `connect` or `sync` is safe to run again. You can exclude a project, or delete everything, on the Agentic profile page at any time.

## Local state

| Path | Contents |
|---|---|
| `~/.config/telos/<assessment-id>.json` | The push token and API origin (mode 0600). Honors `XDG_CONFIG_HOME`. |
| `~/.local/state/telos/<assessment-id>/` | The event queue, session counters, and last push status. Honors `XDG_STATE_HOME`. |
| `.claude/settings.local.json`, `.claude/telos-harness.json` | The hooks and install marker, in your assessment clone. |
| `~/.config/telos/profile.json` | The Agentic profile device token and API origin (mode 0600). |
| `~/.local/state/telos/profile/` | Upload offsets, your repository choices, what `connect` changed in the Claude Code settings, and the last upload status. |

`telos disconnect` removes the hooks and the token. To remove everything else, delete the two `telos` directories above.

`telos profile disconnect` revokes the device, removes exactly the hook entries `connect` added, and deletes `profile.json` and the `profile/` state directory. It leaves `cleanupPeriodDays` raised, so Claude Code keeps your history, and prints the previous value so you can restore it. Uploaded sessions stay on your profile until you delete them on the Agentic profile page.

## Releasing (maintainers)

The package source lives in `harness-cli/` of the Telos repository. `.github/workflows/publish-cli.yml` publishes it with npm trusted publishing (GitHub OIDC).

1. Bump `version` in `harness-cli/package.json` and merge the change.
2. Tag the merge commit `cli-v<version>` (for example `cli-v0.1.1`) and push the tag.
3. CI checks that the tag matches the package version, runs `harness:check` with the production API origin baked in (repository variable `TELOS_BUILD_API_ORIGIN`), and publishes.

**The very first publish is manual.** npm only lets you attach a trusted publisher to a package that already exists:

```sh
cd harness-cli
CI=true TELOS_BUILD_API_ORIGIN=https://<api-origin> npm publish
```

Then open the package on npmjs.com, go to Settings → Trusted publishing, and add the GitHub repository with workflow `publish-cli.yml`.
