# 03 — Matchups and voting

## Goal

The game itself. A school-verified, GitHub-linked user visits the vote page, gets two blind cards of arena-visible classmates, picks who's more cracked (or skips), and both ratings move under Elo in the same transaction that decides the matchup. The reveal shows names and deltas, then deals the next pair.

## Depends on

`02-arena-card.md` — the vote page renders two of its cards. `01` supplies eligibility.

---

## Schema changes

```ts
export const arenaMatchupStatusEnum = pgEnum("arena_matchup_status", [
  "pending",
  "voted",
  "skipped",
  "expired",
]);

export const arenaRating = pgTable(
  "arena_rating",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .unique()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    schoolId: text("school_id").notNull().references(() => school.id),
    rating: integer("rating").notNull().default(1000),
    decidedMatchupCount: integer("decided_matchup_count").notNull().default(0),
    wonMatchupCount: integer("won_matchup_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [index("arena_rating_school_rating_idx").on(table.schoolId, table.rating)],
);

export const arenaMatchup = pgTable(
  "arena_matchup",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    schoolId: text("school_id").notNull().references(() => school.id),
    voterProfileId: text("voter_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    leftProfileId: text("left_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    rightProfileId: text("right_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    status: arenaMatchupStatusEnum("status").notNull().default("pending"),
    winnerProfileId: text("winner_profile_id").references(() => candidateProfile.id),
    leftRatingChange: integer("left_rating_change"),
    rightRatingChange: integer("right_rating_change"),
    servedAt: timestamp("served_at").notNull().defaultNow(),
    decidedAt: timestamp("decided_at"),
  },
  (table) => [
    index("arena_matchup_voter_idx").on(table.voterProfileId, table.servedAt),
    index("arena_matchup_left_idx").on(table.leftProfileId),
    index("arena_matchup_right_idx").on(table.rightProfileId),
  ],
);
```

`ArenaMatchupStatus` joins `ArenaCardMode` in `src/lib/enums/arena.ts` with identical string values. The matchup row is both the served pair and the vote log — the rating changes are stored on it so every point of every rating is auditable, and a future weighted or refitted model (see the README decision log) is a batch job over this table.

`arena_rating` rows are created lazily: the first time a profile is served in a matchup or opens the vote page, not at opt-in. Left/right assignment is randomized at serve time so card position carries no signal.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run these autonomously.

---

## Services

All in `src/server/services/arena/`, framework-agnostic, typed errors in `src/lib/errors/arena.ts`.

### `draw-matchup.ts`

`drawMatchup({ voterProfileId })` — asserts the voter is school-verified and GitHub-linked; returns the voter's existing `pending` matchup if one exists (refresh-proof), else draws a pair and inserts one.

The draw: from the voter's school, profiles satisfying the eligibility invariant, excluding the voter, excluding pairs this voter decided within `ARENA_PAIR_COOLDOWN_DAYS`, weighted toward low `decidedMatchupCount` (so newcomers get judged quickly and ratings converge) with random tie-breaking. Fewer than two eligible classmates throws `ArenaPoolTooSmallError`, which the page renders as the invite-your-classmates state rather than an error.

Before serving, matchups `pending` for longer than `ARENA_MATCHUP_TTL_HOURS` are marked `expired` — a stale pair should not pin two people to one absent voter's tab.

### `decide-matchup.ts`

`decideMatchup({ voterProfileId, matchupId, winnerProfileId })` — or a skip variant flagging `skipped` with no rating movement. One `db.transaction`:

1. Load the matchup `pending` and owned by this voter, else throw (`ArenaMatchupNotPendingError` — the double-submit and forged-id cases collapse into one check).
2. Load both `arena_rating` rows (`FOR UPDATE` ordering by id to avoid deadlocks between concurrent votes touching the same profile).
3. Apply Elo via the pure helper below; floor at `ARENA_RATING_FLOOR`.
4. Update both ratings and counts; mark the matchup `voted` with winner, deltas, `decidedAt`.

Returns both revealed identities and the deltas — the payload the reveal screen renders.

### The Elo helper

`src/lib/helpers/arena/compute-elo-update.ts` — pure, no I/O: `({ winnerRating, loserRating }) => { winnerChange, loserChange }` with `K = ARENA_ELO_K_FACTOR` (32) and the standard expected-score formula. Pure math in `src/lib/` is what makes the one interesting algorithm unit-testable without a database; `tests/unit/` covers symmetry (changes sum to zero above the floor), upset magnitude, and floor clamping.

Constants (`src/lib/constants/arena.ts`): `ARENA_INITIAL_RATING = 1000`, `ARENA_ELO_K_FACTOR = 32`, `ARENA_RATING_FLOOR = 100`, `ARENA_PAIR_COOLDOWN_DAYS = 7`, `ARENA_MATCHUP_TTL_HOURS = 24`, `ARENA_DAILY_VOTE_LIMIT = 50`.

### Abuse posture

The server draws pairs (no self-selected opponents), one pending matchup per voter, a per-voter daily decision cap enforced in Redis (`ARENA_DAILY_VOTE_LIMIT` — generous for enthusiasm, fatal for scripts), the pair cooldown, and the permanent voter-attributed log. Deliberately absent in v1: vote weighting and anomaly detection — both are batch jobs over `arena_matchup` once there is data worth mining.

---

## Routes and UI

```text
src/app/arena/
├── vote/
│   ├── page.tsx                     thin shell → vote view (server component)
│   ├── actions.ts                   drawMatchup / decideMatchup / skip via createAuthenticatedAction
│   └── components/
│       ├── vote-view.tsx            orchestrates matchup → reveal → next
│       ├── matchup-panel.tsx        two blind ArenaCards, vote + skip controls
│       ├── reveal-panel.tsx         identities, deltas, "next matchup"
│       └── arena-onboarding.tsx     eligibility checklist + visibility opt-in prompt
```

`AppRoute` gains `Arena = "/arena"` and `ArenaVote = "/arena/vote"`; `src/middleware.ts` adds `ArenaVote` to the protected routes (`/arena` itself stays public — PR 04 puts the leaderboard under it). The vote page resolves eligibility server-side: not school-verified or no GitHub → `arena-onboarding.tsx` with the missing steps; eligible but not `isArenaVisible` → the onboarding prompt asks once, with the consent copy from the README, before the first pair is dealt (voting while invisible is allowed — the prompt is dismissible).

Optimistic UI per the repo rule: the vote paints the reveal immediately from the client's knowledge (winner picked), reconciles with the action's returned deltas, rolls back to the pending pair on failure.

---

## Open questions

- **Can a voter vote while staying invisible forever?** Yes in this series — eligibility to vote deliberately excludes visibility, so lurking judges exist. If the ratio looks parasitic, the cheap lever is capping invisible votes, not changing schema.
- **Is K = 32 right for a pool this small?** With ~50 players, 32 may be sloshy. A provisional K (64 for a profile's first 10 decided matchups) is a two-line change in the pure helper. Watch, then tune.
- **Should a skip cost something?** Free skips let voters dodge hard calls, which is where Elo gets its information. Counting skips in the daily limit is the likely fix; shipping v1 with skips free and logged.
