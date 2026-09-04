# recruit-me

A recruiter-focused tool that makes it easy to get recruited for software roles — and easy for companies to evaluate the people applying.

Instead of a PDF resume that flattens everything a candidate has actually built, `recruit-me` assembles a living profile from the artifacts that already exist: GitHub activity, the resume itself, and eventually the live demos a candidate has shipped.

## How it works

Every user builds a candidate profile: connect GitHub, upload a resume, add links to live projects, and curate what others see. A profile is private by default and enters the search index only when its owner explicitly opts in.

Any signed-in user can then search those opted-in profiles in natural language and drill into the evidence behind each result.

**There are no user roles yet.** A distinct business experience — shortlisting, outreach, reviewing demo captures — is intended, but it is deliberately not built, and nothing in the schema or the UI branches on a role. That is a deferral, not an omission: adding a role later is a column with a default and no backfill, whereas designing a role-selection step now would mean specifying a product surface that does not exist. See [`docs/plans/search-pipeline/01-foundations.md`](./docs/plans/search-pipeline/01-foundations.md). The planned reversal takes a different shape than a role column: a workspace with members, in [`docs/plans/business-platform/01-organizations.md`](./docs/plans/business-platform/01-organizations.md).

## Data sources

**Phase 1 — what we start with**

- **GitHub** — repos, languages, commit cadence, contribution history, notable projects.
- **Resume** — parsed for roles, dates, skills, and education, then reconciled against the GitHub signal.

**Phase 2 — live project capture**

Candidates add links to sites and demos they have deployed. An agentic browser visits each link, drives the app, and captures screenshots and short video walkthroughs. A recruiter then sees the demo working rather than reading a description of it.

## Stack

- **Next.js** — the web app.
- **Hono** — the API server.
- **Inngest** — background jobs, mounted through the Hono server. Resume parsing, GitHub ingestion, and demo capture all run as durable jobs rather than inline requests.
- **Agent browser** — headless browsing for the phase-2 demo capture.

## Status

Early. Auth, the database schema, and the AI and background-job clients are in place; the ingestion, search, and UI work is still to come. Design docs live in [`docs/plans/search-pipeline/`](./docs/plans/search-pipeline/).

The business side — workspaces, a lead pipeline, calls, and take-home assessments run through a company-installed GitHub App — is designed but not built; that series lives in [`docs/plans/business-platform/`](./docs/plans/business-platform/).

A machine-readable surface over the same evidence — org-scoped API keys, a versioned `/api/v1` read API, and an MCP server a recruiter can point their own agent at — is designed but not built, in [`docs/plans/agent-access/`](./docs/plans/agent-access/). It reads what the pipeline already computed and never re-computes it, and it carries the interpretation the UI would have given each fact. Surfaces that are wanted but not yet designed are written up in [`docs/ideas/`](./docs/ideas/).
