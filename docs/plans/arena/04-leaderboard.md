# 04 — The leaderboard

## Goal

The shareable artifact. `/arena/uiuc` shows the school's ranking — name, avatar, rating, rank, movement — at a URL that can be pasted into a class group chat. Signed-out visitors see enough to want in and a gate where the rest of the table would be; that gate is the series' entire growth thesis cashing out.

## Depends on

`03-matchups-and-voting.md` — the leaderboard is a read over `arena_rating`.

---

## Ranking semantics

> **A rating with too few matchups is noise wearing a number.** Profiles appear on the board proper only after `ARENA_RANKED_MIN_MATCHUPS` (5) decided matchups; below that they sit in an unranked "placements" strip showing progress (`3 of 5 matchups`), which doubles as the newcomer's reason to stay visible while the pool judges them.

The query: `arena_rating` for the school, eligibility invariant still holding (a profile that unlinks GitHub or flips `isArenaVisible` off drops off the board immediately — the rating row persists, the listing does not), split on the placement threshold, ranked by `rating` desc, ties broken by `decidedMatchupCount` desc then `updatedAt` asc. Rank is computed in the query (window function via the Drizzle builder), not stored — storing rank means updating N rows per vote.

`find-school-leaderboard.ts` in `src/server/services/arena/` returns a `SchoolLeaderboard` (`src/lib/types/arena.ts`): school, ranked entries, placement entries, and pool counts. Each entry carries identity, rating, rank, counts, and a 7-day rating delta computed from `arena_matchup` sums — the "↑ 43 this week" that makes a screenshot worth posting. Redis-cache the whole payload per school with a short TTL (60s): every vote technically changes it, nobody needs it live.

---

## Routes and UI

```text
src/app/arena/
├── page.tsx                          resolves the visitor → their school's board, or the index
└── [schoolSlug]/
    ├── page.tsx                      thin shell → leaderboard view
    └── components/
        ├── leaderboard-view.tsx
        ├── leaderboard-row.tsx       rank, avatar, name, rating, 7-day delta
        ├── placements-strip.tsx      unranked profiles, matchup progress
        └── signup-gate.tsx           signed-out: blurred rows + the pitch
```

`AppRoute` gains `ArenaSchool` handling via a builder in `src/lib/helpers/routes/build-arena-route.ts` (the enum stays import-free for the Edge middleware; slug-parameterized paths use the builder, matching the business-platform precedent). The route is **public** — not added to the protected list. An unknown slug renders `notFound()`.

What each visitor sees:

| Visitor | Sees |
|---|---|
| Signed-out | School header, pool count, top `ARENA_PUBLIC_ROW_COUNT` (10) rows in full, remaining rows blurred with real shapes behind `signup-gate.tsx` ("see the full board and where you'd land"), no cards. |
| Signed-in, other school | Same as signed-out but past the gate: the full table. Cards stay school-scoped per the card PR — rows only. |
| Signed-in, this school | Full table, own row highlighted with rank and delta, a "vote" call-to-action into `/arena/vote`, and card popovers on rows (the revealed `ArenaCard`). |

The signed-out top rows are deliberately *unblurred*: the board must be screenshot-able or nobody shares it. Appearing there is exactly what `isArenaVisible`'s consent copy said yes to.

Empty and thin states: fewer than 2 eligible profiles renders the pool counter as the hero ("14 verified Illini so far — the arena opens with your GitHub link") — the same invite-your-classmates energy as `ArenaPoolTooSmallError` on the vote page, and the closest thing v1 has to the unlock-threshold mechanic (a real threshold gate is deferred; see below).

Sharing: the page sets per-school OpenGraph metadata (school name, pool size, top-3 names and ratings) via Next's metadata API. A generated OG *image* is what actually unfurls well in iMessage and Discord, and `next/og` ships with Next — but confirm styling constraints against the repo's Tailwind-token rule before committing to it in implementation.

---

## Open questions

- **Is 10 public rows right?** More rows, better screenshots; fewer rows, stronger gate. A constant (`ARENA_PUBLIC_ROW_COUNT`) either way — tune from signup conversion, not taste.
- **Unlock thresholds.** "The board opens at 25 verified Illini" converts the leaderboard into a referral engine before density exists, but it needs a pre-launch waiting state this series doesn't design. If UIUC seeding stalls, this is the first thing to add, as a `school.unlockThreshold` column and one gate in the page.
- **Does the 7-day delta need a cron?** No — it's computed from `arena_matchup` at read time under the 60s cache. If the sum ever gets slow, the fix is a materialized weekly snapshot, and that decision has a natural home in a future operations PR alongside any seasonal-reset design.
- **Rating history.** `arena_matchup` holds every delta, so a per-profile rating sparkline is a query away. Deferred: it belongs with the self-card preview from the card PR's open questions, not on the board.
