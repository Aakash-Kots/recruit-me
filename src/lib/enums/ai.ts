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
