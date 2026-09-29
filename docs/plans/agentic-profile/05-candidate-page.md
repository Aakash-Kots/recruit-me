# 05 — Candidate page: `/dashboard/agentic-profile`

> **Ships in PR 1**, together with all of [01](01-connection-and-devices.md) and [03](03-ingest-and-storage.md) §1, §3 and §4 ([README → PR plan](README.md#pr-plan)). It is built and tested against seeded data (section 4), before the CLI or the ingest route exist.

## Goal

One place where the candidate consents, connects machines and controls every byte of captured data. After this piece a candidate can:

- read exactly what is and is not collected, and consent;
- generate a connect command and copy it;
- see their connected devices and revoke any of them;
- see every captured project, review `pending` ones (announced by name, nothing uploaded until **Keep**), include or exclude any (excluding deletes its data);
- delete everything.

There is nothing to *view* yet: no digests, no profile, no recruiter surface. The page says so plainly.

## Depends on

- **[01](01-connection-and-devices.md):** `mintAgenticSetupToken`, `listAgenticDevices`, `revokeAgenticDevice`.
- **[03](03-ingest-and-storage.md):** `listAgenticProjects`, `setAgenticProjectStatus`, `deleteAllAgenticData` (§4), and the storage layout the seed script writes to (§3).
- **Not [04](04-cli-profile-commands.md).** The page only prints the command, built from `AGENTIC_CONNECT_COMMAND` (`npx @kismet/cli profile connect`) in `src/lib/constants/agentic-profile.ts`. The command does nothing until PR 3a ships `profile` and the CLI is published; until then the token is exchanged by hand, or the CLI runs from source (Verification).
- **The candidate shell:**
  - pages under `src/app/dashboard/(shell)/`, with `github/` (`page.tsx`, `components/github-panel.tsx`, `github-link-card.tsx`) as the nearest example of a "connect an external thing" page;
  - the nav in `CANDIDATE_NAV_GROUPS` (`src/lib/constants/app-shell.ts`), with icons mapped from `AppNavIcon` (`src/lib/enums/app-shell.ts`) in `src/shared-components/app-sidebar.tsx`;
  - routes in `AppRoute` (`src/lib/enums/routes.ts`).
- **Optimistic updates:** `useOptimisticAction` (`src/hooks/use-optimistic-action.ts`) and `refreshRouter: true` on actions, per `.claude/rules/components.md`. Read that file and two nearby dashboard pages before building.

---

## 1. Route and navigation

- `AppRoute.AgenticProfile = "/dashboard/agentic-profile"`. It is covered by the protected `Dashboard` prefix already.
- `src/app/dashboard/(shell)/agentic-profile/page.tsx` (server component) loads the profile's devices and projects in parallel and renders the sections below.
- `loading.tsx` beside it, page-shaped: a header, the consent card and two list skeletons. It must not cover child routes, and there are none.
- A nav item "Agentic profile" after "Assessments", with a new `AppNavIcon.AgenticProfile` mapped to a Phosphor icon (`TerminalWindow`) in `app-sidebar.tsx`, and `match: Prefix`.

## 2. Sections

Named sub-components in `src/app/dashboard/(shell)/agentic-profile/components/`.

### `agentic-intro.tsx`

The header and a short paragraph:

> Connect Claude Code on your machine and we'll keep a private record of how you work with AI agents, starting with the history already on your computer. **Nobody else can see it yet.** You choose which projects are kept, and you can delete everything at any time.

### `agentic-connect-card.tsx` (client)

Two states, as a discriminated union prop (`{ mode: "consent" } | { mode: "command"; command: string; expiresAt: number }`):

- **Consent.** Two columns, rendered from constants in `src/lib/constants/agentic-profile.ts` so the CLI README and this page say the same thing.

  | Collected | Never leaves your machine |
  |---|---|
  | Your prompts, with secrets redacted | Command output and tool results |
  | The agent's replies (long ones shortened) | File contents and code edits (only line counts) |
  | Which tools ran, file paths, shell commands (redacted, capped) | Images you paste |
  | Token usage, model, Claude Code version | The model's private reasoning text |
  | Claude Code's own title for each session | Your `CLAUDE.md` and other injected context |
  | Project name and git remote | |

  Below it: "Shell commands can mention internal hostnames or URLs. Exclude any project you're not comfortable with." Then a required checkbox ("I understand and want to connect this machine") and **Generate command** (`PrimaryCtaButton`, `cursor-pointer`), disabled until it is ticked.
- **Command.** A monospace block with a copy button: `npx @kismet/cli profile connect <token>`. A countdown to expiry, and **Regenerate** when it runs out. A single line under it: "Run it in a terminal on the machine where you use Claude Code."

The server action `createAgenticConnectCommand` mints the token with the current `AgenticCaptureConsentVersion` and returns the full command. It is not optimistic: the UI needs the token back. When `WORKBENCH_API_PUBLIC_URL` is set, the command ends with `--api <origin>`, as the harness connect command does, so a command copied in dev reaches the dev Hono server rather than the origin baked into the CLI.

### `agentic-devices-list.tsx` (client)

One row per device: hostname, platform icon, "connected {date}", "last seen {relative}", and a **Revoke** button. Revoked devices are listed greyed with "revoked {date}", so the history stays visible.

Revoke is optimistic (`useOptimisticAction`): the row greys immediately, and an error rolls back with a toast. Copy on the confirm popover: "This machine stops uploading. Data it already uploaded stays until you delete it."

Empty state: "No machines connected yet."

### `agentic-projects-list.tsx` (client)

Rows sorted `pending` first, then by last activity. Each row shows display name, remote, session count, prompt count, last activity, and the status.

- **`pending`** rows get a "New — review" badge (semantic tokens only) and two buttons, **Keep** and **Exclude**.
- **`included`** rows get an **Exclude** action.
- **`excluded`** rows are greyed with **Include again**, and the note "Data was deleted. Future sessions will upload."

Exclude opens a confirm dialog ("Delete {n} sessions from {project} and stop capturing it?") and is then optimistic: the row moves to excluded, and the deletion runs in the action.

Empty state: "Nothing captured yet. Connect a machine above."

### `agentic-danger-zone.tsx` (client)

**Delete all captured data.** A destructive button with a confirm dialog that requires typing `delete`. It runs `deleteAllAgenticData`, which also revokes every device. Afterwards the page shows the consent card again.

## 3. Server actions

Appended to `src/app/dashboard/actions.ts`, beside every other candidate action (`.claude/rules/api-conventions.md` forbids per-feature `actions.ts` files). Each action resolves the signed-in user's candidate profile, validates input with a schema from `src/lib/schemas.ts`, and calls one service:

| Action | Service | `refreshRouter` |
|---|---|---|
| `createAgenticConnectCommand` | `mintAgenticSetupToken` | no |
| `revokeAgenticDeviceAction` | `revokeAgenticDevice` | yes |
| `setAgenticProjectStatusAction` | `setAgenticProjectStatus` | yes |
| `deleteAllAgenticDataAction` | `deleteAllAgenticData` | yes |

## 4. Seed data

`scripts/dev/seed-agentic-profile.ts`, run as `bun run dev:seed-agentic-profile --email <candidate email>`, fills one candidate's page with everything the CLI would produce, so every state of the page can be seen without a connected machine. It follows `scripts/dev/seed-test-data.ts` (`dev:seed`): it resets first, and `--reset` alone removes what an earlier run wrote.

It writes, for the candidate profile of the account with that email:

- **Devices:** one seen minutes ago, one last seen weeks ago, and one revoked.
- **Projects**, covering every row state:
  - two `pending` projects with no sessions (announced by a `live` hook; see §5);
  - three `included` projects with different session counts and last-activity dates;
  - one `excluded` project with no sessions;
  - one `local:` project with no remote.
- **Sessions** for each `included` project. They are spread over the last 30 days across the seeded devices, mixing `backfill` and `live` sources, and include a sub-agent row (non-empty `agent_id`) beside its parent. Counts and offsets are plausible but made up.
- **Storage:** one placeholder object per session at its [03](03-ingest-and-storage.md) §3 key (`…/000000000000.jsonl`, one line `{"seed":true}`). Nothing in PR 1 reads object contents. They exist so that Exclude and Delete all can be seen emptying the prefix.

Marking and reset:

- Seeded devices have a `setup_nonce` starting `seed:`.
- Seeded project keys come from a fixed list in the script: `github.com/kismet-seed/<repo>`, plus a `local:` key hashed from a fixed string.
- Reset removes seeded projects through `deleteAgenticProjectData` (storage first, then rows), deletes those project rows, and deletes the seeded devices. It never touches the candidate's real rows. **Delete all** on the page removes everything, seeded or not.

## 5. Opt-in follow-ups (PR 3a)

PR 1 shipped when a `pending` project could already hold sessions. Under the [opt-in rule](03-ingest-and-storage.md#opt-in-rule) it never does, so PR 3a adjusts the page and the seed script to match:

- **Pending rows** show "Nothing uploaded yet" in `ProjectActivity` instead of "0 sessions · 0 prompts".
- **Keep** stays optimistic, with the toast "Sessions upload from this machine's next Claude Code turn in this project, or run `kismet profile sync`."
- **Exclude on a pending row** skips the delete wording: "Stop capturing {project}? Nothing from it was uploaded." with **Exclude** as the confirm label.
- **Consent card:** under the shell-command caveat, add "A repository you open for the first time only sends its name, so you can choose here. Nothing from it uploads until you press Keep."
- **Seed script:** the two `pending` projects get no sessions and no storage objects; the `live` sessions move to `included` projects.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/routes.ts` | `AppRoute.AgenticProfile` |
| `src/lib/enums/app-shell.ts`, `src/lib/constants/app-shell.ts`, `src/shared-components/app-sidebar.tsx` | nav item and icon |
| `src/app/dashboard/(shell)/agentic-profile/page.tsx`, `loading.tsx` | **new** |
| `src/app/dashboard/(shell)/agentic-profile/components/*` | **new**: the five sections, plus `agentic-profile-panel.tsx` (server loader) and `agentic-profile-sections.tsx` (the client owner of the optimistic devices + projects state) |
| `src/app/dashboard/(shell)/layout.tsx` | registers the page skeleton for optimistic navigation |
| `src/app/dashboard/actions.ts` | the four actions |
| `src/lib/constants/agentic-profile.ts` | the collected / not-collected copy, `AGENTIC_CONNECT_COMMAND`, the delete-all confirmation word, the transcript content type |
| `src/lib/helpers/agentic-profile/compare-agentic-projects.ts` | **new**: the project order, shared by the service and the optimistic re-sort |
| `src/lib/schemas.ts` | action input schemas |
| `scripts/dev/seed-agentic-profile.ts`, `package.json` | **new** seed script and its `dev:seed-agentic-profile` entry |

## Verification

1. `bun run check` passes.
2. Manual, **PR 1**, against a dev stack the user starts, after `bun run dev:seed-agentic-profile --email <you>`:
   - devices show all three states, and the revoked one is greyed with its date;
   - projects list `pending` first with the "New — review" badge, and the `local:` project shows no remote;
   - **Keep** moves a pending project to `included` at once;
   - **Exclude** confirms with the session count, moves the row to `excluded` at once, and the project's session folders are gone from storage;
   - **Include again** returns it to `included` with no data;
   - **Revoke** greys the row at once;
   - the checkbox gates **Generate command**, the expiry countdown reaches zero, and **Regenerate** appears;
   - a generated token exchanged by hand ([01](01-connection-and-devices.md) → Verification) adds a device on reload;
   - **Delete all** returns the page to the consent state, empties `agentic-transcripts/<profileId>/`, and revokes every device;
   - after `--reset` on an account with no real data, both empty states show;
   - the loading skeleton matches the page shape and appears instantly on navigation;
   - light and dark themes both use semantic tokens only.
3. Manual, **PR 3a/3b**, with the CLI:
   - running the copied command shows the device on reload, and a backfill shows its projects as `included`;
   - a Claude Code session in a new repo shows up as `pending` with "Nothing uploaded yet", and **Keep** followed by one more turn fills in its sessions;
   - the next hook in an excluded repo gets 410;
   - after **Revoke**, `kismet profile status` reports revoked.

## Open questions

- Should the page show a sample of what was captured (for example the last five condensed prompts of a session), so the candidate can see exactly what we hold? It would build trust, and it is the first step toward the review surface idea 06 needs anyway.
- Does the Overview dashboard get a small "Connect Claude Code" prompt card, or is the nav item enough while this is collection only?
