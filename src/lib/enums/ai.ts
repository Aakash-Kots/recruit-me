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
  WorkbenchPromptScore = "workbench_prompt_score",
  WorkbenchReasoningGraph = "workbench_reasoning_graph",
}

// TS-only: never persisted. The serving provider is on `llm_usage.providerSlug`.
/** Which OpenAI-compatible endpoint a structured completion is sent to. */
export enum LlmProvider {
  OpenRouter = "openrouter",
  Gemini = "gemini",
}
