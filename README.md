# recruit-me

A recruiter-focused tool that makes it easy to get recruited for software roles — and easy for companies to evaluate the people applying.

Instead of a PDF resume that flattens everything a candidate has actually built, `recruit-me` assembles a living profile from the artifacts that already exist: GitHub activity, the resume itself, and eventually the live demos a candidate has shipped.

## Two roles

The product is one app with two distinct experiences:

| Role | What they do |
|---|---|
| **Candidate** | Connects GitHub, uploads a resume, adds links to live projects, and curates what a recruiter sees. |
| **Business** | Browses and evaluates candidate profiles, reviews generated demo captures, and shortlists people to reach out to. |

The UI is role-aware end to end — routing, navigation, and permissions all branch on which role the signed-in user holds.

## Data sources

**Phase 1 — what we start with**

- **GitHub** — repos, languages, commit cadence, contribution history, notable projects.
- **Resume** — parsed for roles, dates, skills, and education, then reconciled against the GitHub signal.

**Phase 2 — live project capture**

Candidates add links to sites and demos they have deployed. An agentic browser visits each link, drives the app, and captures screenshots and short video walkthroughs. A recruiter then sees the demo working rather than reading a description of it.

## Stack

- **Next.js** — the web app, both role experiences.
- **Hono** — the API server.
- **Inngest** — background jobs, mounted through the Hono server. Resume parsing, GitHub ingestion, and demo capture all run as durable jobs rather than inline requests.
- **Agent browser** — headless browsing for the phase-2 demo capture.

## Status

Early. This repo currently holds the project definition; infrastructure and application code are still to come.
