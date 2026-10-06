import { APIUserAbortError } from "openai";
import { MODEL_SUCCESS_CRITERIA_SUGGESTION } from "@/lib/constants/models";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  SUCCESS_CRITERIA_MAX,
  SUCCESS_CRITERIA_SUGGESTION_CONTEXT_HITS,
  SUCCESS_CRITERIA_SUGGESTION_QUERY_BODY_CHARS,
  SUCCESS_CRITERIA_SUGGESTION_TIMEOUT_MS,
  SUCCESS_CRITERIA_SUGGESTIONS_MAX,
} from "@/lib/constants/success-criteria";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import type { CodeTaskType } from "@/lib/enums/assessments";
import { StructuredCompletionTimeoutError } from "@/lib/errors/ai";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { buildSuccessCriteriaSuggestionMessages } from "@/lib/helpers/assessments/build-success-criteria-suggestion-messages";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { resolveSuccessCriteriaSuggestions } from "@/lib/helpers/assessments/resolve-success-criteria-suggestions";
import {
  type CodeTaskReference,
  type RoleAssessmentSuccessCriterion,
  successCriteriaSuggestionOutputSchema,
} from "@/lib/schemas";
import type { SuccessCriteriaSuggestions } from "@/lib/types/assessments";
import type { CompanyContextHit } from "@/lib/types/company-context";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db } from "@/server/db/client";
import { searchCompanyContext } from "@/server/services/company-context/search-company-context";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { findRoleForOrganization } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SuggestSuccessCriteriaServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  title: string;
  body: string;
  stackTags: readonly string[];
  /** The criteria as they would save, with blank rows already dropped. */
  criteria: readonly RoleAssessmentSuccessCriterion[];
  /** The draft's task type; null reads as General. */
  codeTaskType: CodeTaskType | null;
  /** The draft's grader reference, which no suggestion may give away. */
  codeTaskReference: CodeTaskReference | null;
};

type FindSuggestionContextInput = {
  organizationId: string;
  title: string;
  body: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Best effort: a Voyage or search outage must not break the button, so the
// suggestion runs without company context instead.
/** The company context hits most relevant to the brief, or none when search fails. */
async function findSuggestionContext({
  organizationId,
  title,
  body,
}: FindSuggestionContextInput): Promise<CompanyContextHit[]> {
  try {
    const result = await searchCompanyContext({
      organizationId,
      query:
        `${title}\n${body.slice(0, SUCCESS_CRITERIA_SUGGESTION_QUERY_BODY_CHARS)}`.trim(),
      documentTypes: null,
      limit: SUCCESS_CRITERIA_SUGGESTION_CONTEXT_HITS,
    });
    return result.hits;
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown error";
    console.warn(
      `[success-criteria] Company context search failed, suggesting without it: ${reason}`,
    );
    return [];
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Suggesting is an authoring act, so the people who can save an assessment are
// the people who can suggest for it. At the cap it asks for no suggestions and
// only flags, which is what the button's "Check criteria" reads as.
/** Draft new success criteria from a brief and flag weak existing ones, storing nothing. */
export async function suggestSuccessCriteria({
  organizationId,
  actorUserId,
  roleId,
  title,
  body,
  stackTags,
  criteria,
  codeTaskType,
  codeTaskReference,
}: SuggestSuccessCriteriaServiceInput): Promise<SuccessCriteriaSuggestions> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
  });

  const role = await findRoleForOrganization({
    organizationId,
    roleId,
    database: db,
  });
  if (role === null) throw new RoleNotFoundError();

  const contextHits = await findSuggestionContext({
    organizationId,
    title,
    body,
  });
  const count = Math.max(
    0,
    Math.min(
      SUCCESS_CRITERIA_SUGGESTIONS_MAX,
      SUCCESS_CRITERIA_MAX - criteria.length,
    ),
  );

  // The per-request timeout alone would let retries and the fallback model
  // stack up to minutes; this caps the whole call while the author watches.
  const signal = AbortSignal.timeout(SUCCESS_CRITERIA_SUGGESTION_TIMEOUT_MS);
  try {
    const completion = await createStructuredCompletion({
      model: MODEL_SUCCESS_CRITERIA_SUGGESTION,
      schema: successCriteriaSuggestionOutputSchema,
      schemaName: "success_criteria_suggestion",
      stage: LlmCallStage.SuccessCriteriaSuggestion,
      reasoningEffort: ReasoningEffort.Low,
      timeoutMs: SUCCESS_CRITERIA_SUGGESTION_TIMEOUT_MS,
      signal,
      messages: buildSuccessCriteriaSuggestionMessages({
        roleName: role.name,
        roleDescription: role.description,
        title,
        body,
        stackTags,
        contextHits,
        criteria,
        count,
        codeTaskType: resolveCodeTaskType(codeTaskType),
        codeTaskReference,
      }),
    });

    return resolveSuccessCriteriaSuggestions({
      output: completion.data,
      criteria,
      count,
    });
  } catch (error) {
    if (error instanceof APIUserAbortError && signal.aborted) {
      throw new StructuredCompletionTimeoutError(
        "success_criteria_suggestion ran past its time budget",
      );
    }
    throw error;
  }
}
