# 05 — Assessment Invitations

Send an assessment to anyone with an email address, and get them from the invitation to the work in as few steps as possible.

> **Graduated.** This entry is the origin record. The design lives in [`../plans/assessment-invitations/`](../plans/assessment-invitations/README.md).

---

## The thesis

> **Candidate sourcing is external to the platform; completing the assessment happens on the platform.**

A company finds candidates wherever it finds them: a referral, a job board, a cold email, a founder's contacts. Today it can only send an assessment to someone who already has a recruit-me account and has been added as a lead from search. That puts the platform in front of the step it has no claim to — sourcing — and leaves the step it is built for — witnessing the work — unreachable for most of the people a company wants to assess.

The fix is to invert the order. The company brings the email; the platform does the rest: an account for that email, a link that signs the candidate in and lands on the assessment, and GitHub asked for only when the work is about to start.

---

## Why now

Every piece the invitation leads into already exists: briefs, the assessment lifecycle, repository provisioning, the workbench, activity and metrics. What is missing is the front door. `02-hiring-pipeline.md` named it as "the obvious next step" and deliberately left it out of the first version; `business-platform/README.md` records "leads are platform candidates only in v1" with an "add by email" reversal. This is that reversal.

It is also the first thing on the platform that sends an email. `09-operations.md` recorded the notification gap as deliberate and described the path out; an invitation is the case that forces it.

---

## The thinnest useful version

1. A company sends a brief to an email address and says when the invitation expires.
2. The platform creates a guest account and emails a sign-in link to the assessment.
3. The candidate connects GitHub, accepts, and works as they do today.
4. Deadlines close the invitation and the assessment on time.
5. The company can see which step the candidate has reached.

Setting a password, reminders, merging a guest into an account the candidate already had, and a delivery-aware progress timeline follow as their own PRs.

---

## What it depends on

The assessment lifecycle in `06-assessment-lifecycle.md`, Better Auth's magic-link plugin, and an email provider. Nothing in the search pipeline or the workbench changes shape.

---

## Questions it had to answer

- **Our own invitation token, or Better Auth's magic link?** **Better Auth's.** A token of our own that signs people in would re-implement session minting; a token that doesn't sign in adds a step. The link signs into the account, and the assessment page enforces what the candidate may do.
- **Must the candidate sign up first?** **No.** A guest account exists before the email is sent, and the link is the sign-up.
- **When is GitHub required?** **Just before Accept**, not at sign-up; any sign-in method gets the candidate that far.
- **What happens when a link expires or is lost?** **A new one, sent to the invited address, from the page the dead link lands on or from the login page**, until the assessment is closed.
- **What if the candidate already has an account?** **Merge on proof of both identities** — the magic link for the invited email, GitHub for the existing account — and remember the invited email as an alias.
- **Do deadlines mean anything?** **Yes.** Invitations expire, due dates close the assessment and freeze the repository, both rounded up to the hour.
