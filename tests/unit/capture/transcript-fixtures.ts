// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssistantLineFields = {
  uuid: string;
  parentUuid: string;
  timestamp: string;
  messageId: string;
  requestId: string;
  content: Record<string, unknown>;
  outputTokens: number;
  extra?: Record<string, unknown>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Shaped after Claude Code 2.1.274–2.1.286 transcripts: every key and nesting is
// a real line's, every value synthetic. One assistant line holds one content
// block; tool-result and meta user lines carry the turn's promptId too.
const VERSION = "2.1.286";
const SESSION_ID = "6f1e9c74-2a3b-4c8d-9e10-abcdef012345";
const CWD = "/home/candidate/assessment-clone";
const AGENT_ID = "a9465b0fec5bb2d25";

/** The prompt id Claude Code writes on the fixture turn's user lines. */
export const TRANSCRIPT_PROMPT_ID = "b2e7c1d4-0f3a-4e59-8c6b-7d1e2f3a4b5c";

/** The tool use id of the fixture turn's Bash call. */
export const TRANSCRIPT_TOOL_USE_ID = "toolu_01SyntheticBash000000001";

/** The tool use id of the sub-agent's own Read call. */
export const TRANSCRIPT_SUBAGENT_TOOL_USE_ID = "toolu_01SyntheticRead000000002";

/** The sub-agent id on the fixture sub-agent file's lines. */
export const TRANSCRIPT_AGENT_ID = AGENT_ID;

/** The text of the turn's closing reply, which the Stop hook also carries. */
export const TRANSCRIPT_FINAL_REPLY =
  "Added the health check route and a test.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toLine(fields: Record<string, unknown>): string {
  return JSON.stringify({
    userType: "external",
    entrypoint: "cli",
    cwd: CWD,
    sessionId: SESSION_ID,
    version: VERSION,
    gitBranch: "main",
    slug: "synthetic-session-slug",
    ...fields,
  });
}

function toUsage(outputTokens: number): Record<string, unknown> {
  return {
    input_tokens: 4,
    cache_creation_input_tokens: 1_200,
    cache_read_input_tokens: 18_000,
    output_tokens: outputTokens,
    server_tool_use: { web_search_requests: 0, web_fetch_requests: 0 },
    service_tier: "standard",
    cache_creation: {
      ephemeral_1h_input_tokens: 1_200,
      ephemeral_5m_input_tokens: 0,
    },
  };
}

function toAssistantLine(fields: AssistantLineFields): string {
  return toLine({
    parentUuid: fields.parentUuid,
    isSidechain: false,
    message: {
      model: "claude-opus-5-5",
      id: fields.messageId,
      type: "message",
      role: "assistant",
      content: [fields.content],
      stop_reason: null,
      stop_sequence: null,
      usage: toUsage(fields.outputTokens),
    },
    requestId: fields.requestId,
    type: "assistant",
    uuid: fields.uuid,
    timestamp: fields.timestamp,
    ...fields.extra,
  });
}

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A human prompt line, with the turn's promptId. */
export const transcriptPromptLine = toLine({
  parentUuid: null,
  isSidechain: false,
  promptId: TRANSCRIPT_PROMPT_ID,
  type: "user",
  message: { role: "user", content: "Add a health check route." },
  uuid: "11111111-0000-4000-8000-000000000001",
  timestamp: "2026-10-04T10:00:00.000Z",
  permissionMode: "default",
  promptSource: "user",
});

/** A meta line Claude Code injects, which may carry a user-level CLAUDE.md. */
export const transcriptMetaLine = toLine({
  parentUuid: "11111111-0000-4000-8000-000000000001",
  isSidechain: false,
  promptId: TRANSCRIPT_PROMPT_ID,
  type: "user",
  message: {
    role: "user",
    content: "<system-reminder>synthetic</system-reminder>",
  },
  isMeta: true,
  uuid: "11111111-0000-4000-8000-000000000002",
  timestamp: "2026-10-04T10:00:00.010Z",
});

/** The first block of message one: thinking, kept as a count and length only. */
export const transcriptThinkingLine = toAssistantLine({
  uuid: "22222222-0000-4000-8000-000000000001",
  parentUuid: "11111111-0000-4000-8000-000000000002",
  timestamp: "2026-10-04T10:00:02.000Z",
  messageId: "msg_01SyntheticMessage00000001",
  requestId: "req_01SyntheticRequest00000001",
  content: {
    type: "thinking",
    thinking: "Synthetic plan.",
    signature: "c2lnbmF0dXJl",
  },
  outputTokens: 40,
});

/** The second block of message one: a reply between tool calls. */
export const transcriptIntermediateTextLine = toAssistantLine({
  uuid: "22222222-0000-4000-8000-000000000002",
  parentUuid: "22222222-0000-4000-8000-000000000001",
  timestamp: "2026-10-04T10:00:02.500Z",
  messageId: "msg_01SyntheticMessage00000001",
  requestId: "req_01SyntheticRequest00000001",
  content: { type: "text", text: "I'll look at the routes first." },
  outputTokens: 60,
});

/** The last block of message one: the Bash call the hooks also saw. */
export const transcriptToolUseLine = toAssistantLine({
  uuid: "22222222-0000-4000-8000-000000000003",
  parentUuid: "22222222-0000-4000-8000-000000000002",
  timestamp: "2026-10-04T10:00:03.000Z",
  messageId: "msg_01SyntheticMessage00000001",
  requestId: "req_01SyntheticRequest00000001",
  content: {
    type: "tool_use",
    id: TRANSCRIPT_TOOL_USE_ID,
    name: "Bash",
    input: { command: "ls src", description: "List sources" },
  },
  outputTokens: 90,
});

/** The Bash call's result, interrupted by the human. */
export const transcriptToolResultLine = toLine({
  parentUuid: "22222222-0000-4000-8000-000000000003",
  isSidechain: false,
  promptId: TRANSCRIPT_PROMPT_ID,
  type: "user",
  message: {
    role: "user",
    content: [
      {
        tool_use_id: TRANSCRIPT_TOOL_USE_ID,
        type: "tool_result",
        content: "app\nlib",
        is_error: false,
      },
    ],
  },
  uuid: "11111111-0000-4000-8000-000000000003",
  timestamp: "2026-10-04T10:00:04.000Z",
  toolUseResult: {
    stdout: "app\nlib",
    stderr: "",
    interrupted: true,
    isImage: false,
  },
  sourceToolAssistantUUID: "22222222-0000-4000-8000-000000000003",
});

/** The turn's closing reply, which the Stop hook carries too. */
export const transcriptFinalReplyLine = toAssistantLine({
  uuid: "22222222-0000-4000-8000-000000000004",
  parentUuid: "11111111-0000-4000-8000-000000000003",
  timestamp: "2026-10-04T10:00:06.000Z",
  messageId: "msg_01SyntheticMessage00000002",
  requestId: "req_01SyntheticRequest00000002",
  content: { type: "text", text: TRANSCRIPT_FINAL_REPLY },
  outputTokens: 25,
});

/** A request Claude Code is retrying after the connection dropped. */
export const transcriptApiErrorRetryLine = toLine({
  parentUuid: "22222222-0000-4000-8000-000000000004",
  isSidechain: false,
  type: "system",
  subtype: "api_error",
  level: "error",
  error: {
    message: "Connection error.",
    formatted: "Connection dropped (ECONNRESET)",
    connection: { code: "ECONNRESET", message: "synthetic", isSSLError: false },
    isNetworkDown: false,
    rateLimits: null,
    noResponse: null,
  },
  retryInMs: 576,
  retryAttempt: 1,
  maxRetries: 10,
  source: "request_retry",
  timestamp: "2026-10-04T10:00:07.000Z",
  uuid: "33333333-0000-4000-8000-000000000001",
});

/** The synthetic reply Claude Code writes once a request has finally failed. */
export const transcriptApiErrorMessageLine = toAssistantLine({
  uuid: "22222222-0000-4000-8000-000000000005",
  parentUuid: "33333333-0000-4000-8000-000000000001",
  timestamp: "2026-10-04T10:00:08.000Z",
  messageId: "msg_01SyntheticMessage00000003",
  requestId: "req_01SyntheticRequest00000003",
  content: { type: "text", text: "API Error: rate limited" },
  outputTokens: 0,
  extra: { error: "rate_limit", isApiErrorMessage: true, apiErrorStatus: 429 },
});

/** An automatic compaction, with the tokens before it in its metadata. */
export const transcriptCompactBoundaryLine = toLine({
  parentUuid: null,
  logicalParentUuid: "22222222-0000-4000-8000-000000000005",
  isSidechain: false,
  type: "system",
  subtype: "compact_boundary",
  content: "Conversation compacted",
  level: "info",
  compactMetadata: {
    trigger: "auto",
    preTokens: 167_674,
    postTokens: 14_569,
    durationMs: 99_450,
  },
  uuid: "33333333-0000-4000-8000-000000000002",
  timestamp: "2026-10-04T10:01:00.000Z",
});

/** The summary Claude Code writes as a user line after compacting; never stored. */
export const transcriptCompactSummaryLine = toLine({
  parentUuid: "33333333-0000-4000-8000-000000000002",
  isSidechain: false,
  promptId: TRANSCRIPT_PROMPT_ID,
  type: "user",
  message: {
    role: "user",
    content: "This session is being continued from a synthetic summary.",
  },
  isCompactSummary: true,
  uuid: "11111111-0000-4000-8000-000000000004",
  timestamp: "2026-10-04T10:01:00.100Z",
});

/** A prompt the human typed while the agent was busy. */
export const transcriptQueuedCommandLine = toLine({
  parentUuid: "11111111-0000-4000-8000-000000000004",
  isSidechain: false,
  attachment: {
    type: "queued_command",
    prompt: "Also add a test.",
    commandMode: "prompt",
  },
  type: "attachment",
  uuid: "44444444-0000-4000-8000-000000000001",
  timestamp: "2026-10-04T10:01:05.000Z",
});

/** A user line injected by Claude Code, not typed by the human. */
export const transcriptPeerMessageLine = toLine({
  parentUuid: "44444444-0000-4000-8000-000000000001",
  isSidechain: false,
  promptId: TRANSCRIPT_PROMPT_ID,
  type: "user",
  origin: { kind: "peer", name: "synthetic-peer" },
  message: { role: "user", content: "A message from another session." },
  uuid: "11111111-0000-4000-8000-000000000005",
  timestamp: "2026-10-04T10:01:06.000Z",
});

/** An image-only prompt, which keeps nothing a text prompt would. */
export const transcriptImagePromptLine = toLine({
  parentUuid: "11111111-0000-4000-8000-000000000005",
  isSidechain: false,
  promptId: TRANSCRIPT_PROMPT_ID,
  type: "user",
  message: {
    role: "user",
    content: [
      {
        type: "image",
        source: { type: "base64", media_type: "image/png", data: "AAAA" },
      },
    ],
  },
  uuid: "11111111-0000-4000-8000-000000000006",
  timestamp: "2026-10-04T10:01:07.000Z",
});

/** A line of the sub-agent's own file: its id is on every line, as is the sidechain flag. */
export const transcriptSubagentLine = toLine({
  parentUuid: "55555555-0000-4000-8000-000000000000",
  isSidechain: true,
  agentId: AGENT_ID,
  message: {
    model: "claude-haiku-4-5-20251001",
    id: "msg_01SyntheticSubagent0000001",
    type: "message",
    role: "assistant",
    content: [
      {
        type: "tool_use",
        id: TRANSCRIPT_SUBAGENT_TOOL_USE_ID,
        name: "Read",
        input: { file_path: `${CWD}/src/app.ts` },
      },
    ],
    stop_reason: null,
    stop_sequence: null,
    usage: toUsage(30),
  },
  requestId: "req_01SyntheticSubagent0000001",
  type: "assistant",
  uuid: "55555555-0000-4000-8000-000000000001",
  timestamp: "2026-10-04T10:00:05.000Z",
});

/** Line types Claude Code writes that the parser skips. */
export const transcriptSkippedLines: readonly string[] = [
  JSON.stringify({
    type: "queue-operation",
    operation: "enqueue",
    timestamp: "2026-10-04T10:00:00.000Z",
    sessionId: SESSION_ID,
    content: "Add a health check route.",
  }),
  JSON.stringify({
    type: "last-prompt",
    leafUuid: "11111111-0000-4000-8000-000000000001",
    sessionId: SESSION_ID,
  }),
  JSON.stringify({ type: "mode", mode: "plan", sessionId: SESSION_ID }),
  JSON.stringify({
    type: "permission-mode",
    permissionMode: "default",
    sessionId: SESSION_ID,
  }),
  JSON.stringify({
    type: "cost-state",
    sessionId: SESSION_ID,
    totalCostUSD: 0.12,
  }),
  JSON.stringify({ type: "atis-latch", atis: true, sessionId: SESSION_ID }),
  JSON.stringify({
    type: "ai-title",
    aiTitle: "Synthetic title",
    sessionId: SESSION_ID,
  }),
  JSON.stringify({
    type: "file-history-snapshot",
    messageId: "x",
    snapshot: {},
    isSnapshotUpdate: false,
  }),
  toLine({
    parentUuid: "22222222-0000-4000-8000-000000000004",
    isSidechain: false,
    type: "system",
    subtype: "stop_hook_summary",
    uuid: "33333333-0000-4000-8000-000000000003",
    timestamp: "2026-10-04T10:00:06.100Z",
  }),
  toLine({
    parentUuid: "22222222-0000-4000-8000-000000000004",
    isSidechain: false,
    attachment: { type: "nested_memory", content: "CLAUDE.md body" },
    type: "attachment",
    uuid: "44444444-0000-4000-8000-000000000002",
    timestamp: "2026-10-04T10:00:06.200Z",
  }),
];

/** The fixture turn's lines in file order, from the prompt to the queued command. */
export const transcriptTurnLines: readonly string[] = [
  transcriptPromptLine,
  transcriptMetaLine,
  transcriptThinkingLine,
  transcriptIntermediateTextLine,
  transcriptToolUseLine,
  transcriptToolResultLine,
  transcriptFinalReplyLine,
  transcriptApiErrorRetryLine,
  transcriptApiErrorMessageLine,
  transcriptCompactBoundaryLine,
  transcriptCompactSummaryLine,
  transcriptQueuedCommandLine,
  transcriptPeerMessageLine,
  transcriptImagePromptLine,
];
