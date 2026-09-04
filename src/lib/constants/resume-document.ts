// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Document geometry, not presentational sizing: the PDF renderer and the HTML
// re-typeset must agree on every number or the preview contradicts the editor.

/** A4 page geometry and the resume type scale, in PDF points. */
export const RESUME_DOCUMENT_LAYOUT = {
  pageWidth: 595.28,
  pageHeight: 841.89,
  paddingVertical: 48,
  paddingHorizontal: 56,
  bodyFontSize: 10,
  lineHeight: 1.4,
  nameFontSize: 20,
  headlineFontSize: 11,
  headlineGap: 2,
  contactFontSize: 9,
  contactGap: 4,
  sectionGap: 18,
  sectionTitleFontSize: 11,
  sectionTitleLetterSpacing: 1,
  sectionTitlePaddingBottom: 3,
  sectionTitleMarginBottom: 8,
  sectionTitleRuleWidth: 1,
  entryGap: 10,
  entryTitleFontSize: 10.5,
  entryMetaFontSize: 9,
  entryBodyGap: 2,
} as const;

/** The resume's ink, shared by both renderers because a PDF cannot read CSS vars. */
export const RESUME_DOCUMENT_COLORS = {
  body: "#1a1a1a",
  headline: "#444444",
  meta: "#666666",
  rule: "#cccccc",
} as const;

/** Joins skills and contact details; also splits the skills block back apart. */
export const RESUME_DOCUMENT_SEPARATOR = "  ·  ";

/** Joins a role to its company, and a credential to its institution. */
export const RESUME_DOCUMENT_ENTRY_SEPARATOR = " — ";

/** Joins a credential to its field of study. */
export const RESUME_DOCUMENT_CREDENTIAL_SEPARATOR = ", ";

/** Joins a start date to an end date. */
export const RESUME_DOCUMENT_DATE_SEPARATOR = " – ";

/** Stands in for the end of a role the candidate still holds. */
export const RESUME_DOCUMENT_PRESENT_LABEL = "Present";
