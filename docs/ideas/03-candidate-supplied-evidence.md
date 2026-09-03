# 03 — Candidate-supplied evidence

**Status:** shaping. The quick wins have graduated into `docs/plans/evidence-signals/`; this entry keeps the framing and the deeper ideas that did not.

---

## The thesis

> **A link proves that something exists. It does not prove who built it. The useful question is never "what can the candidate show us" but "who is the source of truth for this fact".**

Most professional software work is private, so the verification layer leaves most claims `unsupported`. That is handled fairly — absence is neutral — but fairly is not the same as usefully. The instinct is to let candidates upload evidence: a demo link, a screenshot, a reference. Every one of those has the same flaw. The person with the strongest incentive to misrepresent is the person holding the upload button, and a platform that accepts what they hand over has moved the problem, not solved it.

What works instead is to ask, for each fact a claim rests on, who controls it — and to prefer facts controlled by someone other than the candidate.

---

## The provenance ladder

| Rung | Meaning | Who controls it |
|---|---|---|
| **Witnessed** | The platform saw it happen. | Nobody after the fact. |
| **Attested** | A third party the candidate does not control asserted it. | That third party. |
| **Checked** | The platform read it from a system of record. | The system's own accounting. |
| **Stated** | The candidate said so. | The candidate. |

Two rules follow. Provenance is a fact in the evidence bundle and never a branch in scoring; the adjudicating model weighs it the way it already weighs a capped history. And stated evidence never moves a verdict; it can inform a human reading beside one.

---

## What graduated

Everything reachable with the GitHub token the platform already holds, or checkable in public without a new trust model, is designed in `docs/plans/evidence-signals/`: private contribution counts as presence evidence, public organization memberships matched to employers, pull requests merged by others, dispute annotations, and package-registry ownership linked both ways to an authored repository. None of it needs a new OAuth scope or a business entity.

---

## What did not, and why it is still worth keeping

**Employer email verification.** A candidate forwards, or the platform reads, a DKIM-signed message from the employer's domain — an offer letter, an onboarding email — and the signature proves the domain sent it. This is Attested provenance for an employment claim, and it is the strongest cheap signal for the most common claim type. It is out because reading a candidate's mail, even one message, needs a privacy posture the platform does not have, and asking candidates to forward mail invites forwarding fabricated mail with a real signature on an unrelated message.

**Claim-specific vouches.** A colleague with their own linked GitHub account confirms one specific claim, and the platform checks that the two accounts overlap — same organization, same repositories, same period. Attested, and the overlap check makes a ring of friends vouching for each other visible. Out because it needs an identity for the voucher, a story for what happens when the voucher is wrong, and a way to keep vouching from becoming a favour economy.

**A local git-stats CLI.** The candidate runs a tool against private repositories on their own machine; it emits aggregate statistics only — commit counts by month, languages by lines changed, never file names or content — signed with the candidate's GitHub SSH or GPG key so the platform can tie the output to the linked account. This is the most promising signal for private work and the only way to get technology evidence out of it. Out because it is a separate product surface with its own trust model: the candidate controls the machine the tool runs on, so the output is Stated with extra steps unless the tool can cross-check against something it did not produce, such as signed commits whose signatures GitHub also sees.

**Defend-your-work Q&A.** The platform asks the candidate questions about a cited repository or pull request — why this approach, what broke, what would you change — and records the answers beside the evidence. Witnessed, if timed and unassisted. Out because it belongs to `01-platform-assessments.md` and shares its blocker.

**Demo links bound to a repository.** The one candidate-supplied link that could mean something: a hosted demo whose deployment serves a control token that also appears in the linked repository's HEAD, proving the deploy came from that code. Out because it needs the platform to fetch arbitrary URLs and needs the candidate to change their deployment, for a signal that still says nothing about who wrote the code.

**Sandboxed test runs.** Clone a cited repository, run its test suite in a sandbox, record the result. Checked provenance for a "well-tested" claim. Out because it is expensive, slow, and a claim type nobody extracts yet.

**Cross-candidate anomaly checks.** The same repository cited as sole-authored by two candidates; the same organization created the week both joined the platform; download counts that spike the day a package is declared. Not a signal, a guard. Out because it needs enough candidates for anomalies to be anomalous.

---

## What it depends on

- **A privacy posture** for anything that reads a candidate's mail or private repositories, including what is retained, what a recruiter can see, and how it is deleted.
- **A business entity** for anything a recruiter is expected to act on, which is the same blocker `01-platform-assessments.md` and `02-hiring-pipeline.md` share.
- **Enough candidates** for anomaly checks to mean anything.

---

## Open questions

**Does the ladder need a fifth rung for "candidate-run tooling"?** The git-stats CLI is neither Stated nor Checked: the platform did not read the repository, but the candidate did not type the numbers either. A signed, reproducible tool output may deserve its own rung, or may just be Stated with a note.

**Is employer email the first deep idea to pursue, or the vouch?** Email is stronger per claim; vouches scale to claims email cannot reach. Both need the privacy posture first.

**Should any of this be visible to recruiters as a "how verified is this profile" summary?** A profile-level provenance summary — how many claims rest on Attested facts, how many on Checked — is a natural product surface and a natural gaming target. Worth designing only once there is more than one rung above Checked in the corpus.
