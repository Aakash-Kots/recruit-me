# 06 — Ownership: do they understand what they shipped?

Part of [README](README.md). Depends on [01](01-foundation.md). Grading change questions waits for [03](03-outcome.md), which is deferred ([README](README.md#build-order)). Generating the questions doesn't. Uses the follow-up built in the follow-up config, lifecycle, sandbox and workbench work (B1–B5).

**Measures:** whether the candidate can explain and change the code the agent wrote. It's the strongest separator between an engineer and a passenger: someone who steered understands a design they chose; someone who rubber-stamped can't explain one they never looked at.

**Status: the shape is decided, the grading engineering isn't.** Optional, scored, questions generated at submission, disclosure bumped: decided. How we analyse the answers is still open: see [Grading](#grading-open). Expect this doc to change before it's built.

## Optional

The follow-up stays a per-assessment setting (`follow_up_enabled`). With no follow-up, or one the candidate never opens, Ownership settles as `skipped`. Ranking leaves it out of the composite for that candidate, renormalised rather than zeroed ([07](07-ranking.md#composite)).

## Questions are generated

Today questions are company-written (`follow_up_questions`) and pinned at accept. Generated questions can only be written after submission, once we know which code to ask about. The company configures nothing.

1. **Pick 2–3 targets** at submission, from inputs that exist then. Outcome and Steering haven't run yet, so their results can't be used. Candidates, agent-written code only, preferring code the candidate never edited by hand:
   - large agent-written `code_change` rows;
   - sites of the incident kinds found from L1 alone, with no eval ([eval-chain 05](../eval-chain/05-incidents.md#finding-each-kind)): `large_change`, `test_tampering`, `agent_failure`, `false_success`. `shipped_issue` needs Code's issues, so it's out;
   - the generation call then picks the final 2–3 from these, judging which matter most to the brief and criteria. It already reads the brief and the diff, so this costs no extra call.
2. **Write one question per target** from a fixed set of shapes:
   - **explain:** "why does this function retry here?"
   - **predict:** "what happens if the upstream returns an empty page?"
   - **change:** "make it handle X"
3. **Pin them** onto the attempt's follow-up before it opens. Company-written questions, if any, are asked as well.

The session record isn't ready for about 10 minutes after submission, so generation reads live L1 and the final diff. If generation fails or is late, the follow-up opens with the company's questions only. Generated ones are skipped, not waited on.

Generation is a model call at submission. It isn't an eval run and has no run row; it's capped at $2 and logged like the publish-time jobs.

## Grading (open)

What's decided:

- **Change questions** are graded by running: the follow-up sandbox's final diff goes through the Outcome QA pass ([03](03-outcome.md)) against the change question's ask, in a check-runner sandbox ([02](02-check-runner.md)).
- **Explanations** get one verdict each, `accurate`, `partly_accurate`, `inaccurate` or `no_answer`, quoting the transcript span it relied on.
- **Score:** a fixed rule over the answer verdicts and the change verdict, giving a 0–1 score and a 1–5 level. No model picks it.
- **Transcription** uses the same Gemini client as recording observations.

What's open is how we get from the recording to those verdicts without brute-forcing it:

| Option | How | Trade-off |
|---|---|---|
| **A. Whole recording** | Transcribe the whole follow-up, then grade each answer against the diff in one call | Simplest. Pays for silence and screen time, and asks one call to find answers and grade them |
| **B. Segment by question** | The follow-up UI already knows when each question was on screen. Transcribe only those spans and grade each answer with only its target code | Cheaper and narrower, in keeping with "the model judges narrowly". Needs reliable per-question timestamps from the follow-up client |
| **C. Structured answers** | Ask the candidate to answer each question in a field (typed or a per-question voice clip) instead of free talk | Cleanest input. Changes the follow-up experience and loses the unscripted signal |

Questions to settle before a PR doc:

- Is explaining aloud on camera the right medium, or a cost the candidate shouldn't pay?
- Does "predict" need running to grade, the way "change" does?
- How to grade an answer that's right about the code but wrong about the reason?

## Disclosure

The follow-up consent already says audio is analysed by Gemini. It gains a line saying answers are graded, and `ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION` goes up. Attempts pinned to an earlier version aren't graded: Ownership settles as `skipped` for them, with a reason.

## Cost

Transcription and grading, capped at $2 per run ([01](01-foundation.md#cost-caps)), plus the change question's Outcome QA pass.

## Done when

Written once grading is settled. At minimum:

- A dev submission with a follow-up opens with 2–3 generated questions aimed at agent-written code.
- An assessment without a follow-up settles Ownership as `skipped`, and ranking leaves it out.
- An attempt on the old disclosure version is never graded.
