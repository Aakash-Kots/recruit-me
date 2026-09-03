# 01 — Platform-Native Assessments

A company defines a project it wants a candidate to build. The platform provisions the repository, watches the work, and returns an evidence-backed report — instead of the take-home landing in a zip file attached to an email.

> **Graduated.** This entry is the origin record. The design lives in [`../plans/business-platform/`](../plans/business-platform/README.md); the assessment track is PRs `04` through `08` there, and the questions below are answered or carried forward in that charter.

---

## The thesis

> **The verification layer is capped by what candidates happened to do in public. An assessment is the only work the platform witnesses from the first commit.**

`README.md` in `docs/plans/search-pipeline/` is candid about the ceiling: `Unsupported` is the overwhelmingly common verdict, because most professional software work happens in private repositories that will never be visible. A senior engineer with fifteen years of experience may have a near-empty public GitHub. The pipeline handles this correctly — absence is neutral, never a penalty — but handling it correctly is not the same as solving it. For a large fraction of candidates the verification layer simply contributes nothing.

An assessment repository is the missing input, and it is strictly richer than any public repository could be. Not just the commits, but the brief the work was written against, every diff, the full timeline, and the constraints the candidate was working under. `06-claim-verification.md` gathers evidence by inferring intent from commit messages and language byte counts. Here the intent is a document that existed before the first line of code.

The secondary motivation is more immediate: project assessments today happen entirely off-platform, and the leads they generate arrive through email, LinkedIn, Slack and referrals with nothing reconciling them. That half is [`02-hiring-pipeline.md`](./02-hiring-pipeline.md), and it is the cheaper problem.

---

## Why it fits the existing architecture

`docs/plans/search-pipeline/README.md` → "The extensibility contract" defines exactly two seams, and states the rule that protects them: if a new source requires an `if (source === "github")` branch inside retrieval or ranking, the abstraction has leaked. Assessments must clear that bar, and they do — but they are unusual in landing on *both* seams at once.

**Seam 1 — everything embeddable becomes a chunk.** The brief, the submitted diff, and the candidate's own write-up become `profile_chunk` rows under a new `chunkType`. Retrieval code does not change.

**Seam 2 — everything verifiable becomes a claim plus evidence.** This is the interesting half. Every other source on this seam produces a *claim* that then needs a gatherer to hunt for supporting evidence, and usually fails to find any. An assessment inverts that: the rubric produces the claim, and the platform already holds the evidence because it watched the work happen. The claims arrive natively corroborated.

That inversion is the whole argument for the feature, and it is also the thing most likely to get designed wrong. The temptation will be to special-case assessment claims into the scoring layer because they are "better" evidence. They are not a different *kind* of thing — they are the same claim-plus-evidence shape with an unusually strong evidence bundle. Confidence belongs in the verdict, not in a branch.

> **The leak test: if assessment handling needs its own branch inside retrieval or ranking, push it back behind a seam.**

---

## Product-defining constraints

These are not implementation details. Each one is the kind of constraint that, got backwards, makes the feature actively harmful rather than merely worse — the same register as the fairness constraint in the search pipeline charter.

### 1. Progress reporting is milestone state, never a commit feed

> **The company sees where the work stands. It never sees when the candidate was awake.**

```text
Company sees:        stage — started / in progress / submitted
                     milestone completion
                     aggregate effort shape

Company never sees:  commit timestamps
                     a live activity stream
                     time-of-day or weekend patterns
```

Commit timing measures free time, not skill. A candidate with a current job and dependants commits at 11pm and on Sundays; a candidate between jobs commits at 2pm on a Tuesday. Streaming that difference to a prospective employer surfaces a signal that correlates with life circumstances and not with engineering ability, and invites judgement on velocity for the same reason.

The candidate must be shown the exact contents of the left column before starting, in those words. A feature that quietly reports more than the candidate believes it does is the version that ends up as a screenshot.

### 2. A score is advisory input to a human, never a decision

> **Every score cites the diff hunks it was computed from, or it does not ship.**

Two tiers, and the tiers must be visibly labelled as different things:

- **Deterministic** — does it build, do the tests pass, does the linter pass, does a security scanner flag anything, what is the coverage. Reproducible, defensible, and effectively free to compute.
- **Model judgement** — convention adherence, design quality, readability. Cited to specific hunks, exactly as `08-ranking-and-explanation.md` requires search results to be cited to evidence rows.

The ordering matters. A rubric grounded in deterministic checks first is defensible under challenge in a way that an LLM's opinion of "code cleanliness" never is, and a plausible number with no provenance is worse than no number — it launders a guess as a measurement.

There is a regulatory dimension worth recording rather than discovering later: automated employment decision tools are regulated, with NYC Local Law 144 requiring bias audits and the EU AI Act classing employment screening as high-risk. Advisory, human-in-the-loop, and evidence-cited is both the better product and the materially better posture.

### 3. Assume AI assistance and design the assessment around it

> **Grading "did they write good code" now substantially grades the model.**

Every candidate will use an agent, and no plausible amount of detection changes that. An assessment built on the assumption of unassisted work measures tool access.

What survives AI assistance is judgement: how the candidate handled ambiguity in the brief, how they responded to a mid-project requirement change, whether the tests they wrote test the right thing, and whether they can defend their own diff. Permitting AI explicitly and asking for the transcript is more informative than a ban that cannot be enforced — the transcript shows how someone directs a tool, which is the actual skill.

One cheap, highly discriminating addition worth flagging early: a short async step where the candidate answers questions about their own submitted diff. It costs one model call and a few minutes of candidate time, and it separates authorship from procurement better than any static analysis.

### 4. The artifact must be reusable, or nobody finishes it

> **A take-home is a tax. A portfolio piece is an investment. The difference is whether it survives the application.**

Take-homes are widely resented, and the resentment is rational: multi-day unpaid work, thrown away, for one company that may not reply. That produces a completion-rate problem no amount of good UI fixes.

The candidate keeping the repository and the verified result permanently — visible to every company on the platform, not just the one that set it — changes the arithmetic rather than apologising for it. It also implies a tier split worth naming now, because it shapes everything downstream: **standard** assessments, defined by the platform, that any company can point at and a candidate completes once; and **company-private** assessments for organisations that need something specific.

Standard assessments are the version that scales. Company-private ones are the version companies will ask for first.

### 5. Absence of an assessment must be neutral

> **The same asymmetry as `Unsupported`: a completed assessment may help, a missing one must not hurt.**

Directly parallel to the fairness constraint in the search pipeline charter, and it fails in exactly the same way if inverted. Assessments select for people with a spare weekend. Ranking down candidates who have not done one would systematically demote senior engineers with jobs and families in favour of juniors with time — which is the same failure the pipeline already went to some trouble to avoid, reintroduced through a side door.

---

## What this unlocks that nothing else does

Over time the platform accumulates `(brief, submitted diff, rubric score, actual hiring outcome)` tuples.

That is the dataset `10-evaluation-and-ops.md` cannot otherwise obtain. Its open question *"Who labels the golden set?"* identifies relevance judgement as real, recurring, expensive human effort. Assessment outcomes are labels generated as a by-product of companies doing what they were going to do anyway — and they are labels against the only ground truth that matters, which is whether the person was actually hired and whether that worked out.

It is the one part of this that a competitor cannot copy by building the same features.

---

## The thinnest useful version

Deliberately small. Everything genuinely interesting about this idea is also optional.

1. A company picks a **standard brief** from a small platform-defined set. No builder.
2. The platform creates the repository and invites both parties.
3. The candidate works, and opens a pull request when done.
4. On PR open: deterministic checks run, then one model rubric pass over the diff.
5. The company sees a report where every claim links to the hunk behind it.

Not in v1: custom rubrics, milestone tracking, live progress, a brief marketplace, the defend-your-PR step, and any notion of a score that travels across companies. Each of those is defensible on its own and none of them are needed to learn whether companies will actually run an assessment here.

---

## What it depends on

- **A business entity, which does not exist.** `01-foundations.md` → "No roles" defers roles entirely: no `user_role` enum, no `role` column, no `business_profile`, and every user implicitly a candidate. Its open question — *"When does the business side get built, and does it need a role then?"* — asks for an actual recruiter-facing requirement rather than a README sentence. This is that requirement.

- **A separate GitHub App.** The sharpest technical constraint, and the reason to write this down now rather than discover it during implementation. The current integration is a plain OAuth app running on Better Auth's default read-only scopes. `02-github-ingestion.md` is explicit that scope changes are *"close to a one-way door"* — classic OAuth tokens are long-lived and cannot be refreshed, so widening scopes later means a per-user re-consent campaign, not a config change — and that `repo` scope would mean holding tokens that can read a candidate's employer's source code.

  > **Repository creation must be a separate, narrowly-permissioned GitHub App installed per assessment. Never a scope bump on the sign-in app.**

  Getting this wrong is not a refactor. It is a re-consent campaign across every user who ever signed in.

- **Webhooks, which do not exist.** `server/routes/` is empty, and the only resync trigger today is a Better Auth `account.update.after` hook that fires on sign-in. Watching assessment progress needs genuine push events.

- **Sequencing.** Most of the payoff is in feeding the verification layer, so this is worth substantially more after search works than before. It is also worth less than [`02-hiring-pipeline.md`](./02-hiring-pipeline.md), which is cheaper and is the container this slots into.

---

## Open questions

- **Who owns the assessment repository?** Three options, with different consequences for post-process access, candidate portability, and IP: the company's organisation, a platform-owned organisation, or the candidate's own repository from a company template. Platform-owned is the only one where access is durably controlled *and* the candidate keeps a portable artifact after the company walks away — which constraint 4 depends on entirely — but it makes the platform a GitHub organisation admin at scale, with the billing and code-custody questions that follow. **Must be settled before any GitHub App permission set is chosen**, because both are expensive to reverse.

- **Are assessments paid?** Unpaid multi-day projects have a completion-rate problem and a reputational one, and they select for free time in exactly the way constraint 5 warns about. Reusability is the argument for leaving them unpaid; payment is the argument for letting them be larger than a few hours. The two interact and cannot be decided separately.

- **Does the candidate see their own scores before the company does?** The same appeals question is already open in both `04-claim-extraction.md` and `06-claim-verification.md`, unresolved in both. The answer here should almost certainly match whatever is decided there, and deciding them independently would produce a product where a candidate can contest a resume verdict but not a rubric score, or the reverse.

- **Does a poor result damage a candidate's profile globally, or only with the company that set it?** Constraint 5 covers absence and says nothing about a bad outcome. If a poor result travels, attempting an assessment carries downside risk, and rational candidates stop attempting them — which kills the supply side of the feature. If it never travels, the standard-assessment tier loses most of its point.

- **A full assessment builder, or a small set of well-designed standard briefs?** A builder is far more work and produces worse assessments, because most companies write bad take-homes and a builder faithfully reproduces that. Standard briefs are cheaper, better, and reusable across companies — but they are a content problem, not an engineering one, and nobody has costed writing them. Settle before any rubric-authoring UI is designed.

- **How is a stalled assessment handled?** Most started take-homes are never finished. Silence is the common case, not the exception, and a system that shows a company an indefinite "in progress" is worse than one that closes the loop. Interacts with constraint 1 — expiry is a milestone, which is reportable; inferring abandonment from commit gaps is not.
