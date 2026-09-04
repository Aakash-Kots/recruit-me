// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Each rule maps to a downstream failure: an invented date verifies against
// nothing, a paraphrase loses the nouns claims cite, a normalized title hides
// seniority inference in the parser where it cannot be audited.
const PARSE_RULES = [
  "Never infer a date that is not present in the document. If no date is stated, emit null. Do not guess a year from context.",
  "Preserve the candidate's own wording in every description, verbatim. Do not paraphrase, summarize, or rewrite bullet points.",
  "Do not normalize job titles. Record the title exactly as written, even when it is unusual.",
  "Set isCurrent to true only when the document says the role is ongoing, and leave endedOn null in that case.",
  "Record only what the document states. Do not add skills, employers, or credentials that do not appear in it.",
  "A project is only a project when the resume presents it under a projects or portfolio heading. Never convert a job into a project.",
  "Emit summary only for an opening paragraph the resume actually prints, verbatim. Never write one by condensing the rest of the document.",
  "Copy every URL exactly as printed, including a missing scheme or a trailing path. Do not expand, shorten, or complete an address.",
  "A certification is a named credential awarded by an issuer. A degree belongs in education, and a course with no credential belongs nowhere.",
] as const;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Build the resume parse prompt. Passing null omits the text layer, which is
 * how the multimodal path asks the model to read the attached document instead.
 */
export function buildResumeParsePrompt(extractedText: string | null): string {
  const rules = PARSE_RULES.map((rule, index) => `${index + 1}. ${rule}`).join(
    "\n",
  );

  const source =
    extractedText === null
      ? "The resume is attached as a document. Read it directly, including any content that is an image rather than selectable text."
      : `The resume text follows between the markers.\n\n<resume>\n${extractedText}\n</resume>`;

  return [
    "Extract the structured content of this resume into the required JSON schema.",
    "",
    "Rules:",
    rules,
    "",
    source,
  ].join("\n");
}
