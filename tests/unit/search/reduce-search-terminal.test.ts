import { describe, expect, test } from "vitest";
import { ChunkType } from "@/lib/enums/chunks";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { EventStreamClientEventKind } from "@/lib/enums/event-stream";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import {
  SearchStage,
  SearchStreamEvent,
  SearchTerminalCommand,
  SearchTerminalStatus,
  TerminalDispatchKind,
  TerminalLineKind,
  TerminalLineScope,
} from "@/lib/enums/search-terminal";
import { reduceSearchTerminal } from "@/lib/helpers/search/reduce-search-terminal";
import type { SearchStreamMessage, SearchTerminalResult } from "@/lib/schemas";
import type {
  SearchTerminalDispatch,
  SearchTerminalState,
} from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildState(
  overrides: Partial<SearchTerminalState> = {},
): SearchTerminalState {
  return {
    status: SearchTerminalStatus.Idle,
    lines: [],
    draft: "",
    openLineIds: [],
    activeStage: null,
    runIndex: 1,
    ...overrides,
  };
}

function buildResult(id: string): SearchTerminalResult {
  return {
    candidateProfileId: id,
    userId: `user-${id}`,
    name: "Dana Okafor",
    headline: "Backend engineer",
    location: "Remote (EU)",
    yearsExperience: 8,
    finalScore: 0.87,
    scoreBreakdown: {
      relevance: 0.5,
      evidence: 0.2,
      recency: 0.1,
      depth: 0.07,
      contradictionPenalty: 0,
    },
    claimVerdicts: [
      {
        profileClaimId: `${id}-claim`,
        claimType: ClaimType.Technology,
        statement: "Wrote Go in production",
        subject: "go",
        verdict: ClaimVerdict.Corroborated,
        confidence: 0.9,
        rationale: "412 commits in acme/gateway",
        adjudicatedAt: "2026-08-01T00:00:00.000Z",
      },
    ],
    citedEvidence: [{ label: "acme/gateway", url: "https://github.com/acme" }],
    matchedChunks: [
      { id: `${id}-chunk`, chunkType: ChunkType.RepoSummary, content: "…" },
    ],
    repositories: [],
  };
}

function toStreamDispatch(message: SearchStreamMessage): SearchTerminalDispatch {
  return {
    kind: TerminalDispatchKind.Stream,
    event: {
      kind: EventStreamClientEventKind.Message,
      event: message.event,
      data: message,
    },
  };
}

/** Feed one run's results in, one frame per person, the way the route emits them. */
function applyResults(
  state: SearchTerminalState,
  results: SearchTerminalResult[],
): SearchTerminalState {
  return results.reduce(
    (current, result, index) =>
      reduceSearchTerminal(
        current,
        toStreamDispatch({
          event: SearchStreamEvent.Result,
          result,
          ordinal: index + 1,
          roleCandidates: [],
        }),
      ),
    state,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceSearchTerminal", () => {
  test("beginning a run echoes the query and advances the run index", () => {
    const next = reduceSearchTerminal(buildState(), {
      kind: TerminalDispatchKind.BeginRun,
      rawQuery: "senior go engineer",
    });

    expect(next.runIndex).toBe(2);
    expect(next.status).toBe(SearchTerminalStatus.Streaming);
    expect(next.lines).toEqual([
      {
        id: "2:prompt",
        kind: TerminalLineKind.Prompt,
        rawQuery: "senior go engineer",
      },
    ]);
  });

  // The pipeline log is gone from the buffer entirely: a stage changes one
  // field, and the sentence it drives is rendered beside the buffer, not in it.
  test("a stage frame moves the status line without printing anything", () => {
    const next = reduceSearchTerminal(
      buildState(),
      toStreamDispatch({
        event: SearchStreamEvent.Status,
        stage: SearchStage.Recall,
      }),
    );

    expect(next.activeStage).toBe(SearchStage.Recall);
    expect(next.lines).toEqual([]);
  });

  test("results become ordered lines, numbered by the server", () => {
    const next = applyResults(buildState(), [
      buildResult("a"),
      buildResult("b"),
    ]);

    expect(
      next.lines.map((line) =>
        line.kind === TerminalLineKind.Result ? line.ordinal : null,
      ),
    ).toEqual([1, 2]);
  });

  // A re-sent frame must not renumber `open N` under the reader, so a result
  // line is keyed on the person rather than on its position in the buffer.
  test("a repeated result frame replaces its card rather than duplicating it", () => {
    const once = applyResults(buildState(), [buildResult("a")]);
    const twice = applyResults(once, [buildResult("a")]);

    expect(
      twice.lines.filter((line) => line.kind === TerminalLineKind.Result),
    ).toHaveLength(1);
  });

  // The two causes look identical on the page and are completely different
  // problems, so the empty state has to say which one this is.
  test("an empty result set names the cause it actually had", () => {
    const nothingMatched = reduceSearchTerminal(
      buildState(),
      toStreamDispatch({
        event: SearchStreamEvent.Empty,
        vectorHitCount: 0,
        fullTextHitCount: 0,
      }),
    );
    const nobodySurvived = reduceSearchTerminal(
      buildState(),
      toStreamDispatch({
        event: SearchStreamEvent.Empty,
        vectorHitCount: 40,
        fullTextHitCount: 7,
      }),
    );

    expect(nothingMatched.lines[0]).toMatchObject({
      kind: TerminalLineKind.Empty,
      text: expect.stringContaining("No chunks matched"),
    });
    expect(nobodySurvived.lines[0]).toMatchObject({
      kind: TerminalLineKind.Empty,
      text: expect.stringContaining("no profile survived hydration"),
    });
  });

  test("open then close toggles one result's evidence", () => {
    const withResult = applyResults(buildState(), [buildResult("a")]);

    const opened = reduceSearchTerminal(withResult, {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Open, ordinal: 1 },
    });
    expect(opened.openLineIds).toEqual(["1:result:a"]);

    const closed = reduceSearchTerminal(opened, {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Close, ordinal: 1 },
    });
    expect(closed.openLineIds).toEqual([]);
  });

  test("opening something already open is a no-op, not a toggle", () => {
    const withResult = applyResults(buildState(), [buildResult("a")]);
    const opened = reduceSearchTerminal(withResult, {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Open, ordinal: 1 },
    });
    const again = reduceSearchTerminal(opened, {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Open, ordinal: 1 },
    });

    expect(again.openLineIds).toEqual(["1:result:a"]);
  });

  test("opening a result that is not there says so", () => {
    const next = reduceSearchTerminal(buildState(), {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Open, ordinal: 9 },
    });

    expect(next.lines[0]).toMatchObject({
      kind: TerminalLineKind.Error,
      text: "there is no result 9 to open.",
      scope: TerminalLineScope.Command,
    });
  });

  test("help prints the command list as command output", () => {
    const next = reduceSearchTerminal(buildState(), {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Help },
    });

    expect(next.lines[0]).toMatchObject({
      kind: TerminalLineKind.Note,
      scope: TerminalLineScope.Command,
    });
  });

  test("a failed frame is an error of the run, at the stage it stopped", () => {
    const next = reduceSearchTerminal(
      buildState(),
      toStreamDispatch({
        event: SearchStreamEvent.Failed,
        stage: SearchStage.Recall,
        message: "Search failed. Try again.",
      }),
    );

    expect(next.status).toBe(SearchTerminalStatus.Failed);
    expect(next.lines[0]).toMatchObject({
      kind: TerminalLineKind.Error,
      stage: SearchStage.Recall,
      scope: TerminalLineScope.Run,
    });
  });

  // With earlier searches still on screen the same ordinal exists several
  // times, and only the newest run's is the one meant.
  test("an ordinal addresses the newest run, not an earlier one", () => {
    const firstRun = applyResults(buildState(), [buildResult("old")]);
    const secondRun = reduceSearchTerminal(firstRun, {
      kind: TerminalDispatchKind.BeginRun,
      rawQuery: "another search",
    });
    const withNewResults = applyResults(secondRun, [buildResult("new")]);

    const opened = reduceSearchTerminal(withNewResults, {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Open, ordinal: 1 },
    });

    expect(opened.openLineIds).toEqual(["2:result:new"]);
  });

  // A sentence still saying "sorting the closest matches…" after the stream has
  // ended is worse than no sentence at all.
  test("a stream that ends mid-stage takes the status line down", () => {
    const running = reduceSearchTerminal(
      buildState(),
      toStreamDispatch({
        event: SearchStreamEvent.Status,
        stage: SearchStage.Rerank,
      }),
    );
    const ended = reduceSearchTerminal(running, {
      kind: TerminalDispatchKind.Stream,
      event: { kind: EventStreamClientEventKind.Completed },
    });

    expect(ended.status).toBe(SearchTerminalStatus.Settled);
    expect(ended.activeStage).toBeNull();
  });

  // The count goes above the cards rather than below them: it is what a reader
  // wants before scanning, and keeping it in the buffer is what stops a second
  // search from erasing the first one's.
  test("a settled run is headed by its own count", () => {
    const withResults = applyResults(buildState(), [
      buildResult("a"),
      buildResult("b"),
    ]);
    const ended = reduceSearchTerminal(withResults, {
      kind: TerminalDispatchKind.Stream,
      event: { kind: EventStreamClientEventKind.Completed },
    });

    expect(ended.lines[0]).toMatchObject({
      kind: TerminalLineKind.Note,
      text: "Found 2 people.",
      scope: TerminalLineScope.Run,
    });
    expect(ended.lines[1]).toMatchObject({ kind: TerminalLineKind.Result });
  });

  // Both the summary and the footnote derive their ids from runIndex alone, so
  // closing the same run twice would splice a second line under a key React is
  // already rendering.
  test("closing the same run twice adds nothing the second time", () => {
    const settle = (state: SearchTerminalState) =>
      reduceSearchTerminal(state, {
        kind: TerminalDispatchKind.Stream,
        event: { kind: EventStreamClientEventKind.Completed },
      });

    const once = settle(applyResults(buildState(), [buildResult("a")]));
    const twice = settle(once);

    expect(twice.lines).toEqual(once.lines);
  });

  test("a run with no unsupported verdicts carries no footnote about them", () => {
    const ended = reduceSearchTerminal(
      applyResults(buildState(), [buildResult("a")]),
      {
        kind: TerminalDispatchKind.Stream,
        event: { kind: EventStreamClientEventKind.Completed },
      },
    );

    expect(
      ended.lines.filter((line) => line.kind === TerminalLineKind.Note),
    ).toHaveLength(1);
  });

  test("a transport failure appends an error and stops the terminal", () => {
    const next = reduceSearchTerminal(buildState(), {
      kind: TerminalDispatchKind.Stream,
      event: {
        kind: EventStreamClientEventKind.Failed,
        message: "The connection was lost.",
      },
    });

    expect(next.status).toBe(SearchTerminalStatus.Failed);
    expect(next.lines[0]).toMatchObject({
      kind: TerminalLineKind.Error,
      text: "The connection was lost. Press enter to re-run.",
      scope: TerminalLineScope.Run,
    });
  });

  test("adding a role candidate appends it to that card and no other", () => {
    const withResults = applyResults(buildState(), [
      buildResult("a"),
      buildResult("b"),
    ]);
    const next = reduceSearchTerminal(withResults, {
      kind: TerminalDispatchKind.AddRoleCandidate,
      lineId: "1:result:a",
      roleCandidate: {
        roleCandidateId: "ld-1",
        candidateProfileId: "a",
        roleId: "pl-1",
        roleName: "Backend hire",
        status: RoleCandidateStatus.Active,
      },
    });

    expect(next.lines[0]).toMatchObject({ id: "1:result:a", roleCandidates: [{ roleCandidateId: "ld-1" }] });
    expect(next.lines[1]).toMatchObject({ id: "1:result:b", roleCandidates: [] });
  });

  test("adding a role candidate the card already shows replaces it rather than doubling it", () => {
    const roleCandidate = {
      roleCandidateId: "ld-1",
      candidateProfileId: "a",
      roleId: "pl-1",
      roleName: "Backend hire",
      status: RoleCandidateStatus.Rejected,
    };
    const withRoleCandidate = reduceSearchTerminal(
      applyResults(buildState(), [buildResult("a")]),
      { kind: TerminalDispatchKind.AddRoleCandidate, lineId: "1:result:a", roleCandidate },
    );
    const next = reduceSearchTerminal(withRoleCandidate, {
      kind: TerminalDispatchKind.AddRoleCandidate,
      lineId: "1:result:a",
      roleCandidate: { ...roleCandidate, roleName: "Backend engineer" },
    });

    // toMatchObject holds arrays to their exact length, so a doubled role candidate fails.
    expect(next.lines[0]).toMatchObject({
      roleCandidates: [{ roleCandidateId: "ld-1", roleName: "Backend engineer" }],
    });
  });

  test("clear empties the buffer and any expansions with it", () => {
    const withResult = applyResults(
      buildState({ openLineIds: ["1:result:a"], draft: "half typed" }),
      [buildResult("a")],
    );
    const cleared = reduceSearchTerminal(withResult, {
      kind: TerminalDispatchKind.Command,
      action: { command: SearchTerminalCommand.Clear },
    });

    expect(cleared).toMatchObject({ lines: [], openLineIds: [], draft: "" });
  });
});
