# 04 — Campus Arena

## Thesis

The platform's hardest problem is candidate supply: recruiters only show up if verified developers are already here. Every prior growth surface (landing page, search) speaks to businesses. This idea speaks to students.

> **A leaderboard is only credible if the ranked material cannot be faked — and this platform already ingests authored-commit history, filters bulk-import spam, and adjudicates resume claims against GitHub evidence. The verification pipeline built for recruiters is, unchanged, the anti-gaming layer every dev-ranking site has died without.**

The surface: per-university arenas where verified students judge pairs of classmates' *evidence* — real repos, real authored commits, resume claims checked against both — and an Elo rating emerges from the votes. "Who's more cracked?" as a game, with the platform's data as the game board.

The growth loop: seeing the leaderboard is free; playing requires exactly what the platform needs — a signup, a school-email verification, and a linked GitHub account. School rivalry does the distribution.

---

## Constraints that shaped it

- **The arena is a separate surface, not a feature of the recruiter product.** Ratings live in their own tables, are never read by search, and never touch a claim verdict. `docs/plans/evidence-signals/` rules that stated or social signal can never move a verdict; an Elo is the most stated signal there is.
- **Opt-in, like everything else.** `isSearchable` is opt-in; arena visibility is a second, independent opt-in. A student can compete without being recruitable, and vice versa.
- **Judged on evidence, not faces.** The matchup card is the ingested and verified material. Identity is revealed after the vote, not before.
- **One campus at a time.** A global leaderboard with forty people is dead; one campus with forty people is a scene. UIUC first.

---

## Open questions at graduation

Answered in the plan series: how a school email is verified (Microsoft sign-in, domain match), where ratings live, how pairs are drawn, what the card shows. Still open there: default visibility, vote weighting, public shareability of cards.

Status and forward link live in the index: this entry graduated into [`../plans/arena/`](../plans/arena/README.md).
