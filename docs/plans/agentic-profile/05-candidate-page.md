# 05 — Candidate page: `/dashboard/agentic-profile`

## Goal

One place where the candidate consents, connects machines and controls every byte of captured data. After this piece a candidate can:

- read exactly what is and is not collected, and consent;
- generate a connect command and copy it;
- see their connected devices and revoke any of them;
- see every captured project, review `pending` ones, include or exclude any (excluding deletes its data);
- delete everything.

There is nothing to *view* yet: no digests, no profile, no recruiter surface. The page says so plainly.

## Depends on

- **[01](01-connection-and-devices.md):** `mintAgenticSetupToken`, `listAgenticDevices`, `revokeAgenticDevice`.
- **[03](03-ingest-and-storage.md):** `listAgenticProjects`, `setAgenticProjectStatus`, `deleteAllAgenticData`.
- **[04](04-cli-profile-commands.md):** the command the page prints.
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
  | Project name and git remote | Your `CLAUDE.md` and other injected context |

  Below it: "Shell commands can mention internal hostnames or URLs. Exclude any project you're not comfortable with." Then a required checkbox ("I understand and want to connect this machine") and **Generate command** (`PrimaryCtaButton`, `cursor-pointer`), disabled until it is ticked.
- **Command.** A monospace block with a copy button: `npx @recruit-me/cli profile connect <token>`. A countdown to expiry, and **Regenerate** when it runs out. A single line under it: "Run it in a terminal on the machine where you use Claude Code."

The server action `createAgenticConnectCommand` mints the token with the current `AgenticCaptureConsentVersion` and returns the full command. It is not optimistic: the UI needs the token back.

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

`src/app/dashboard/(shell)/agentic-profile/actions.ts`, following the existing action client and the Actions file-section order. Each action resolves the signed-in user's candidate profile, validates input with a schema from `src/lib/schemas.ts`, and calls one service:

| Action | Service | `refreshRouter` |
|---|---|---|
| `createAgenticConnectCommand` | `mintAgenticSetupToken` | no |
| `revokeAgenticDeviceAction` | `revokeAgenticDevice` | yes |
| `setAgenticProjectStatusAction` | `setAgenticProjectStatus` | yes |
| `deleteAllAgenticDataAction` | `deleteAllAgenticData` | yes |

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/routes.ts` | `AppRoute.AgenticProfile` |
| `src/lib/enums/app-shell.ts`, `src/lib/constants/app-shell.ts`, `src/shared-components/app-sidebar.tsx` | nav item and icon |
| `src/app/dashboard/(shell)/agentic-profile/page.tsx`, `loading.tsx`, `actions.ts` | **new** |
| `src/app/dashboard/(shell)/agentic-profile/components/*` | **new**: the five sections |
| `src/lib/constants/agentic-profile.ts` | the collected / not-collected copy |
| `src/lib/schemas.ts` | action input schemas |

## Verification

1. `bun run check` passes.
2. Manual, against a dev stack the user starts:
   - the checkbox gates **Generate command**, and the command runs;
   - the expiry countdown reaches zero and **Regenerate** appears;
   - running the command shows the device on reload, and a backfill shows its projects as `included`;
   - a Claude Code session in a new repo shows up as `pending`;
   - Exclude removes the row's data (check the storage prefix) and the next hook in that repo gets 410;
   - Revoke greys the row at once, and `recruit-me profile status` reports revoked;
   - Delete all returns the page to the consent state and empties the storage prefix;
   - the loading skeleton matches the page shape and appears instantly on navigation;
   - light and dark themes both use semantic tokens only.

## Open questions

- Should the page show a sample of what was captured (for example the last five condensed prompts of a session), so the candidate can see exactly what we hold? It would build trust, and it is the first step toward the review surface idea 06 needs anyway.
- Does the Overview dashboard get a small "Connect Claude Code" prompt card, or is the nav item enough while this is collection only?
