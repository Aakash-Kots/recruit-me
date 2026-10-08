// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Who authored a turn in a chat completion. */
export enum MessageRole {
  System = "system",
  User = "user",
  Assistant = "assistant",
}

/** How much reasoning budget OpenRouter should allocate to a call. */
export enum ReasoningEffort {
  Max = "max",
  XHigh = "xhigh",
  High = "high",
  Medium = "medium",
  Low = "low",
  Minimal = "minimal",
  None = "none",
}

/** Kinds of content a single user turn can carry. */
export enum ContentPartType {
  Text = "text",
  File = "file",
}

/** How OpenRouter's file-parser plugin should read an attached PDF. */
export enum OpenRouterPdfEngine {
  /** Hands the file to the model's own multimodal reader; no per-page billing. */
  Native = "native",
  /** Extracts the text layer only — no better than reading it ourselves. */
  Text = "pdf-text",
  /** A dedicated OCR pass, billed per page. */
  Ocr = "mistral-ocr",
}

/** Voyage distinguishes indexed documents from search queries when embedding. */
export enum VoyageInputType {
  Document = "document",
  Query = "query",
}

// One member per real call site, so spend is attributable to a stage rather than
// to a model shared by several of them.
/** Which pipeline stage a vendor call was made for. */
export enum LlmCallStage {
  ResumeParse = "resume_parse",
  ResumeSkillClassification = "resume_skill_classification",
  ClaimExtraction = "claim_extraction",
  CommitSummary = "commit_summary",
  ClaimAdjudication = "claim_adjudication",
  QueryUnderstanding = "query_understanding",
  ChunkEmbedding = "chunk_embedding",
  QueryEmbedding = "query_embedding",
  CandidateRerank = "candidate_rerank",
  ClaimRerank = "claim_rerank",
  ResumeAnalysis = "resume_analysis",
  /** Offline model comparison, kept apart so its spend is not read as production. */
  ModelBakeoff = "model_bakeoff",
  /** Retired prompt scoring; kept because persisted usage rows carry it. */
  WorkbenchPromptScore = "workbench_prompt_score",
  /** Retired reasoning graph; kept because persisted usage rows carry it. */
  WorkbenchReasoningGraph = "workbench_reasoning_graph",
  /** Retired single-assessment chat; kept because persisted usage rows carry it. */
  RecruiterAssessmentChat = "recruiter_assessment_chat",
  /** The workspace copilot's tool-using chat across every record the org owns. */
  Copilot = "copilot",
  /** The decision-model pre-screen that settles a claim before adjudication. */
  ClaimTriage = "claim_triage",
  /** A platform eval judging one submitted assessment. */
  AssessmentEval = "assessment_eval",
  /** Reading a scanned company document into markdown when it has no text layer. */
  CompanyDocumentTranscription = "company_document_transcription",
  /** The one-line situating context written for each company document chunk. */
  CompanyChunkContext = "company_chunk_context",
  /** Reranking company document chunks for a workspace search. */
  CompanyContextRerank = "company_context_rerank",
  /** Gemini watching one window of an assessment's screen recording. */
  RecordingObservation = "recording_observation",
  /** One provider session of a live simulation voice call, priced by modality. */
  SimulationCall = "simulation_call",
  /** Drafting and linting a code assessment's success criteria from its brief. */
  SuccessCriteriaSuggestion = "success_criteria_suggestion",
  /** A model labelling the items of one frozen session record. */
  CaptureAnnotation = "capture_annotation",
}

// TS-only: never persisted. The serving provider is on `llm_usage.providerSlug`.
/** Which vendor API a model call is sent to. */
export enum LlmProvider {
  OpenRouter = "openrouter",
  /** The direct Gemini API, for recording video only. */
  Gemini = "gemini",
  /** The direct Anthropic API, for the Code eval reviewer only. */
  Anthropic = "anthropic",
}

// TS-only: never persisted. Anthropic's own names, so an Anthropic SDK maps a
// proxy refusal to the right exception.
/** The error `type` strings Anthropic answers with. */
export enum AnthropicErrorType {
  InvalidRequest = "invalid_request_error",
  Authentication = "authentication_error",
  Billing = "billing_error",
  Permission = "permission_error",
  NotFound = "not_found_error",
  RequestTooLarge = "request_too_large",
  RateLimit = "rate_limit_error",
  Api = "api_error",
}

// Only the pick-one kind is asked today; the API's other kinds join as a caller needs them.
/** The kinds of question a System One decision model answers. */
export enum DecisionQuestionType {
  Choice = "choice",
}

/** The kinds of event a streaming tool-using completion yields. */
export enum ToolCompletionEventKind {
  /** A fragment of the model's user-facing answer text. */
  Delta = "delta",
  /** A fragment of a thinking model's reasoning, shown apart from the answer. */
  ReasoningDelta = "reasoning_delta",
  /** A follow-up model request began after the previous round's tools ran. */
  RoundStarted = "round_started",
  /** The model asked to call a tool, with validated arguments. */
  ToolCall = "tool_call",
  /** A tool ran and produced a (possibly truncated) result. */
  ToolResult = "tool_result",
  /** The loop finished; carries usage and the served model. */
  Done = "done",
  /** The loop failed; carries a message. */
  Failed = "failed",
}
