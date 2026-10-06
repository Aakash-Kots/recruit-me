# 02 — Check runner

Part of [README](README.md). Depends on [01](01-foundation.md).

The sandbox that **runs** a submission: it installs it, builds it, runs its tests and gives a shell to whichever agent needs one. It judges nothing itself. Four pieces use it:

| User | What it runs |
|---|---|
| Setup detection (below) | an agent working out the setup and test commands on the template |
| [Outcome](03-outcome.md) | baseline checks, then the QA pass on the submission |
| [Ownership](06-ownership.md) | the Outcome QA pass on the follow-up sandbox's final diff |
| [Agent baseline](10-agent-baseline.md) | Outcome on the agent's work |

## The sandbox

- **A dedicated E2B template**, separate from the read-only code-review template. Code review never executes candidate code, and this one does nothing else.
- **One sandbox per run, never batched.** Code review packs several submissions into one VM because it only reads them. This one executes candidate code, so two submissions never share a VM.
- **Clone sources:**
  - a submission or follow-up from GitHub at a pinned SHA, with a short-lived installation token used for the clone and then discarded;
  - an agent-baseline bundle from Supabase Storage through a signed URL ([10](10-agent-baseline.md)).
- **Network:** on for setup (installing dependencies), then off for everything after. A QA agent can't fetch, post or exfiltrate.
- **No secrets inside.** No Telos tokens, proxy keys or installation tokens remain once the clone is done. The QA agent's model calls leave through the eval model proxy, outside the sandbox, with a run-scoped token held by the runner process, not the shell.
- **Time cap** per run, a constant beside the other code-review timings. A run that hits it reports what finished and marks the rest `not_assessable`.

## Baseline checks

Deterministic, run before any agent:

1. **Install** with the setup command.
2. **Build**, if the project has a build command.
3. **The existing test suite**, at the baseline SHA and at head. A test that passed at baseline and fails at head is a regression, not a guess.
4. **The candidate's own tests:** tests the diff adds or changes, at head.

Each check records its command, exit code, duration and a capped tail of its output. Together they form a `CheckRunReport`, stored on the Outcome run that requested it. Outcome reads it, and so does the report's build and test status line.

## Setup detection

Companies don't configure checks. An agent works them out.

- **What it does:** an agent with a shell inspects the template repository (manifests, lockfiles, CI config, README) and returns a setup command, an optional build command and the existing test command. It runs each to confirm it works on the untouched template.
- **What the company sees:** the wizard shows them as detected ("Checks: `bun install`, `bun test` ✓"). The company can edit them but doesn't have to. An edited command is marked as company-set and detection never overwrites it.
- **Where it lives:** a `checkSetup` jsonb on `role_assessment` holding the commands, who set each, when it was detected and the hash of the inputs it was detected from. It's pinned onto the assessment at issue, like the success criteria, so a later edit never changes how an in-flight attempt is graded.
- **Failure:** if detection can't find a working setup, the wizard says so and asks for the commands. Publish isn't blocked. Outcome then runs only the QA pass, without baseline checks.

### When it runs

- **Triggers:** the template repository is set or changed, or the company asks for "Detect again". A push to the template's default branch also triggers it, if the template's installation sends push webhooks.
- **Debounced:** one Inngest event, `role-assessment.checks-stale`, debounced per role assessment (`key: event.data.roleAssessmentId`, period about 5 minutes, max wait about 30 minutes), the pattern of `capture/project-scope.ts`. A burst of wizard saves runs detection once.
- **Skipped when nothing changed:** the inputs hash (template repo and its head SHA) is compared before running, the way `exercisesLastTestedHash` guards simulation re-tests.
- **At publish:** if the stored hash is stale, publish sends the same event. It never waits for it.

The untouched-template criteria check uses the same event and debounce, with the brief and criteria added to its inputs ([03](03-outcome.md#at-publish)).

## Cost

E2B time per run, plus the model only in setup detection (capped at $2 per detection, [01](01-foundation.md#cost-caps)). Baseline checks make no model calls.

## Done when

- A template with an obvious setup (`package.json` with test script) is detected without edits, and the wizard shows the commands.
- A submission whose head breaks an existing test shows that test as a regression in the `CheckRunReport`.
- From inside a running check sandbox, an outbound request after setup fails, and no token is found in the environment or on disk.
- Ten quick wizard saves produce one detection run.
