# PR 4: add an assessment from the role page

Follows PR 3 in [README.md](README.md). No migration.

## Problem

Setting up one role's assessment takes three separate places today. You write a brief under **Assessments → Briefs**, click **Make active** there, and then attach it in **Role settings**. The role page, which is where you're hiring, has no way to add one.

The settings dropdown also only lists active briefs, so a brief you have just created doesn't appear in it ("No other active briefs") until you go back and activate it.

## Change

The role page becomes the place you set up a role's assessments. Role settings keeps reordering and removing.

The page also drops its candidates × briefs table, which got cramped and scrolled sideways once a role had more than a couple of briefs. Assessments and candidates are rounded, bordered cards.

### Role page layout

How the page looks depends on how many assessments the role has (its active role assessments, plus any archived ones that still hold attempts):

- **None:** a standalone empty state, "No assessments on this role yet", with an **Add assessment** button. Candidates who are already on the role are still listed below it, without an assessment on their cards.
- **One:** no brief cards. One muted line names the brief (linking to it) and shows its format and hours on the left and its counts on the right. The candidate cards follow.
- **Two or more:** a wrapping grid of selectable brief cards (`sm:grid-cols-2 lg:grid-cols-3`), in role order. Each card shows:
  - the title;
  - the role assessment's format, hours and environment (`describeAssessmentSettings`);
  - a Draft or Archived label, when one applies;
  - the counts, as "N sent · N open · N submitted" (`countRoleAssessmentProgress`);
  - for managers, a **Settings** icon that opens the role assessment settings dialog (not on archived ones);
  - an icon link to the brief.

  Clicking a card selects it and gives it a `ring-primary` border. The selection is kept in `?brief=` through the page's `replaceState` URL state, and the first card is the default. For managers, a dashed **+ Add assessment** tile comes last.

The candidates sit under the same filter bar, decision tabs, language filter and sort as before. Each candidate is a card showing their progress on the selected brief:
- the avatar, the name linking to the lead, and the headline;
- the assessment pill with its evals inline, or "Not sent", plus Send when `isCellSendable` holds;
- the decision label and menu.

The counts run over every candidate on the role, not only the visible tab, so they don't change as you filter.

### Assessments page

The Live/Closed list under **Assessments**, and the in-progress and did-not-finish lists on a brief's Insights tab, become grids of cards (`assessment-list-card.tsx`), replacing the list-box rows. Each card links to the assessment and shows the candidate, the status, the brief title where it varies, the deadline, and the timing line for timed assessments.

### "Add assessment" on the role page

The button is for managers only and sits in two places:

- the role header, next to **Role settings**;
- the empty state of a role with no assessments, and the dashed tile after the brief cards.

All of them open the same dialog.

### The dialog (`roles/[roleId]/components/add-role-assessment-dialog.tsx`)

It's a shadcn `Dialog` in three steps: choose, pick or title the brief, then settings.

**Step 1: choose.** Two large option buttons side by side. Each is a `rounded-lg border` button with an icon, a title and a single line of copy, plus `cursor-pointer` and a hover/focus ring:

```text
┌───────────────── Add an assessment ─────────────────┐
│  ┌──────────────────────┐  ┌──────────────────────┐ │
│  │ [ClipboardText]      │  │ [PencilSimple]       │ │
│  │ Use an existing brief│  │ Write a new brief    │ │
│  │ Pick one from your   │  │ Start a draft for    │ │
│  │ workspace library.   │  │ this role.           │ │
│  └──────────────────────┘  └──────────────────────┘ │
└──────────────────────────────────────────────────────┘
```

**Step 2a: existing.**
- A list of the workspace's briefs that aren't on this role. Each shows its title, its version and last update (`describeBriefMeta`), and a Draft label for drafts.
- Pick one, then click **Next** to go to settings.
- A **Back** button returns to step 1.
- If every brief is already on the role, the list is replaced with copy pointing to "Write a new brief".

**Step 2b: new.**
- A title input and **Next** to go to settings.
- It reuses the fields and validation from `create-brief-form.tsx`.

**Step 3: settings.** How this role gives the assessment out, in the shared `AssessmentSettingsFields` (`components/assessment-settings-fields.tsx`): format, time limit and start window or hours and days, environment, and evals. It starts from `ROLE_ASSESSMENT_DEFAULT_SETTINGS`. **Back** returns to step 2.
- From an existing brief, **Add to role** adds the role assessment; the dialog closes and the page refreshes.
- From a new brief, **Create and write it** creates a draft brief already on the role with these settings, then goes to the brief editor.

The same fields are in the role assessment settings dialog (`role-assessment-settings-dialog.tsx`), which saves through `updateWorkspaceRoleAssessment`. Attempts already sent keep the settings they were sent with.

### Drafts can sit on a role

- The add path refuses only **archived** briefs. It no longer refuses everything that isn't active.
- A draft brief shows a Draft `StatusLabel`, like the Archived label, and its candidate cards have no Send until the brief is made active. `isCellSendable` already requires Active, so no change is needed there.
- Every send picker (lead page, person page, search) already filters to active briefs, so drafts never become sendable.
- Role settings' **Add assessment** button opens the same dialog, which lists drafts too.

### Copy

On role surfaces, say "assessment" rather than "brief": the button, the dialog title and the empty state ("No assessments on this role yet"). Brief cards stay titled with the brief's title.

## Services and actions

- **`addRoleAssessment`** (`services/roles/add-role-assessment.ts`, new):
  - Manager only.
  - Appends one role assessment, with its settings, at the end of the role's list. An archived row for the same brief is brought back with the new settings.
  - Refuses an archived brief, and a brief the role already hosts (`BriefAlreadyOnRoleError`).
  - It's a single add rather than a whole-list save, so it can't clobber a concurrent edit in settings.
- **`createBrief`** takes an optional `role: { roleId, settings }`. When it's given, the brief and its `role_assessment` row are written in one transaction. The append logic is shared with `addRoleAssessment` through `services/roles/helpers.ts`.
- **Available briefs:**
  - The role page loads the briefs not on this role, excluding archived ones, for managers only.
  - `loadRoleSettings` does the same.
  - Extract `readAvailableRoleBriefs` into `services/roles/helpers.ts` so the two share it.
- **Actions** (`src/app/org/[orgSlug]/actions.ts`): `addWorkspaceRoleAssessment`, `updateWorkspaceRoleAssessment`, and `createWorkspaceBrief` gains `role`.
- **Schemas** (`src/lib/schemas.ts`): `roleAssessmentSettingsSchema`, `addRoleAssessmentSchema`, `updateRoleAssessmentSchema`, and `createBriefSchema` gains an optional `role`.

## Out of scope

- Editing a brief inside the dialog. Writing a brief stays on its editor page.
- A "back to role" link on the brief editor.

## Verify

- `bun run check`, plus unit tests for:
  - `addRoleAssessment` position, unarchiving and refusals;
  - `updateRoleAssessment` normalising settings and refusing archived rows;
  - `removeRoleAssessment` archiving with attempts and deleting without.
- By hand:
  - **Existing brief:** from a role with no assessments, click **Add assessment**, then **Use an existing brief**. Pick a draft, set it timed on the settings step, and add it; the card shows Draft and the time limit, and no candidate card has Send. Make the brief active; Send appears.
  - **Same brief, second role:** add it to another role as a take-home; each role sends its own format.
  - **New brief:** **Write a new brief**, then settings, lands on the editor, and the brief is already on the role.
  - **Settings:** change a role assessment's settings from its card; attempts already sent keep theirs.
  - **Two or more briefs:** the cards show, clicking one switches the candidate cards and updates `?brief=`, and reloading keeps the selection. With four or more, the cards wrap instead of scrolling sideways.
  - **Non-manager:** sees no **Add assessment** button and no dashed tile.
  - **Assessments page:** Live/Closed and the Insights lists render as cards and link to each assessment.
