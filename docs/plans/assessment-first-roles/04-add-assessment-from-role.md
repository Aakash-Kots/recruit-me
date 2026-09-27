# PR 4: add an assessment from the role page

Follows PR 3 in [README.md](README.md). No migration.

## Problem

Setting up one role's assessment takes three separate places today. You write a brief under **Assessments → Briefs**, click **Make active** there, and then attach it in **Role settings**. The role page, which is where you're hiring, has no way to add one.

The settings dropdown also only lists active briefs, so a brief you have just created doesn't appear in it ("No other active briefs") until you go back and activate it.

## Change

The role page becomes the place you set up a role's assessments. Role settings keeps reordering and removing.

The page also drops its candidates × briefs table, which got cramped and scrolled sideways once a role had more than a couple of briefs. Assessments and candidates are rounded, bordered cards.

### Role page layout

How the page looks depends on how many assessments the role has (the attached briefs, plus any "Not on role" briefs that still hold work):

- **None:** a standalone empty state, "No assessments on this role yet", with an **Add assessment** button. Candidates who are already on the role are still listed below it, without an assessment on their cards.
- **One:** no brief cards. One muted line names the brief (linking to it) and shows its format and hours on the left and its counts on the right. The candidate cards follow.
- **Two or more:** a wrapping grid of selectable brief cards (`sm:grid-cols-2 lg:grid-cols-3`), in role order. Each card shows:
  - the title;
  - the format and hours (`describeBriefTimeBudget`);
  - a Draft or Not on role label, when one applies;
  - the counts, as "N sent · N open · N submitted" (`countRoleBriefProgress`);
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

It's a shadcn `Dialog` in two steps.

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
- A list of the workspace's briefs that aren't on this role. Each shows its title, its format and hours (`describeBriefTimeBudget`), and a Draft label for drafts.
- Pick one, then click **Add to role**. The dialog closes and the page refreshes with the new brief.
- A **Back** button returns to step 1.
- If every brief is already on the role, the list is replaced with copy pointing to "Write a new brief".

**Step 2b: new.**
- A title input and a **Create and write it** button. This creates a draft brief already on the role, then goes to the brief editor.
- It reuses the fields and validation from `create-brief-form.tsx`.

### Drafts can sit on a role

- `setRoleBriefs` and the new add path refuse only **archived** briefs. They no longer refuse everything that isn't active.
- A draft brief shows a Draft `StatusLabel`, like the "Not on role" label, and its candidate cards have no Send until the brief is made active. `isCellSendable` already requires Active, so no change is needed there.
- Every send picker (lead page, person page, search) already filters to active briefs, so drafts never become sendable.
- Role settings' **Add a brief** dropdown lists drafts too.

### Copy

On role surfaces, say "assessment" rather than "brief": the button, the dialog title and the empty state ("No assessments on this role yet"). Brief cards stay titled with the brief's title.

## Services and actions

- **`addRoleBrief`** (`services/roles/add-role-brief.ts`, new):
  - Manager only.
  - Appends one brief at the end of the role's list.
  - Refuses an archived brief, and a brief already on the role (a unique violation maps to a new `BriefAlreadyOnRoleError`).
  - It's a single-brief add rather than a `setRoleBriefs` call, so it can't clobber a concurrent edit in settings.
- **`createBrief`** takes an optional `roleId`. When it's given, the brief and its `role_brief` row are written in one transaction. The append logic is shared with `addRoleBrief` through `services/roles/helpers.ts`.
- **Available briefs:**
  - The role page loads the briefs not on this role, excluding archived ones, for managers only.
  - `loadRoleSettings` does the same.
  - Extract `readAvailableRoleBriefs` into `services/roles/helpers.ts` so the two share it.
- **Actions** (`src/app/org/[orgSlug]/actions.ts`): `addWorkspaceRoleBrief`, and `createWorkspaceBrief` gains `roleId`.
- **Schemas** (`src/lib/schemas.ts`): `addRoleBriefSchema`, and `createBriefSchema` gains `roleId` as optional.

## Out of scope

- Editing a brief inside the dialog. Writing a brief stays on its editor page.
- A "back to role" link on the brief editor.

## Verify

- `bun run check`, plus unit tests for:
  - `addRoleBrief` position and refusals;
  - `setRoleBriefs` accepting drafts and refusing archived briefs.
- By hand:
  - **Existing brief:** from a role with no assessments, click **Add assessment**, then **Use an existing brief**. Pick a draft; the single-brief line shows Draft and no candidate card has Send. Make the brief active; Send appears.
  - **New brief:** **Write a new brief** lands on the editor, and the brief is already on the role.
  - **Two or more briefs:** the cards show, clicking one switches the candidate cards and updates `?brief=`, and reloading keeps the selection. With four or more, the cards wrap instead of scrolling sideways.
  - **Non-manager:** sees no **Add assessment** button and no dashed tile.
  - **Assessments page:** Live/Closed and the Insights lists render as cards and link to each assessment.
