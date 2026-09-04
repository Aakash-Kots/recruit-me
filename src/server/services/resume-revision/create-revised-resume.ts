import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { RESUME_PDF_CONTENT_TYPE } from "@/lib/constants/resume";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import { NotFoundError } from "@/lib/errors/common";
import {
  ResumeRevisionStaleError,
  ResumeRevisionStateError,
} from "@/lib/errors/resume-revision";
import { serializeParsedResumeText } from "@/lib/helpers/resume/serialize-parsed-resume-text";
import { toDistinctSkills } from "@/lib/helpers/resume/to-distinct-skills";
import { toResumeDate } from "@/lib/helpers/resume/to-resume-date";
import { diffResumeExperiences } from "@/lib/helpers/resume-revision/diff-resume-experiences";
import { toParsedResumeFromDraft } from "@/lib/helpers/resume-revision/to-parsed-resume-from-draft";
import type { RevisedResumeResult } from "@/lib/types/resume-revision";
import type { RevisionSourceExperience } from "@/lib/types/resume-revision";
import { db, type DbOrTransaction } from "@/server/db/client";
import type { ResumeExperience } from "@/server/db/types";
import {
  profileClaim,
  resume,
  resumeCertification,
  resumeEducation,
  resumeExperience,
  resumeLink,
  resumeProject,
  resumeRevision,
  resumeSkill,
} from "@/server/db/schema";
import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { findResumeSkills } from "@/server/services/resume/find-resume-skills";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateRevisedResumeInput = {
  revisionId: string;
  /** Pre-generated so the PDF is uploaded to this resume's key before the write. */
  newResumeId: string;
  storageKey: string;
  byteSize: number;
  originalFilename: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Flatten a stored experience row into the pure shape the diff compares. */
function toSourceExperience(
  experience: ResumeExperience,
): RevisionSourceExperience {
  return {
    id: experience.id,
    companyName: experience.companyName,
    title: experience.title,
    startedOn: experience.startedOn?.toISOString().slice(0, 10) ?? null,
    endedOn: experience.endedOn?.toISOString().slice(0, 10) ?? null,
    isCurrent: experience.isCurrent,
    description: experience.description,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Promote a revision's draft to the candidate's live resume, preserving the rows
 * it left untouched so their claims and verdicts survive, and reporting only the
 * changed rows for re-extraction. One transaction, so a retry cannot half-apply.
 */
export async function createRevisedResume(
  input: CreateRevisedResumeInput,
): Promise<RevisedResumeResult> {
  const database = input.database ?? db;

  return database.transaction(async (transaction) => {
    const [revision] = await transaction
      .select()
      .from(resumeRevision)
      .where(eq(resumeRevision.id, input.revisionId))
      .limit(1);
    if (!revision) throw new NotFoundError(`No revision ${input.revisionId}`);
    if (revision.status !== ResumeRevisionStatus.Draft) {
      throw new ResumeRevisionStateError();
    }
    const draft = revision.draftPayload;
    if (!draft) {
      throw new ResumeRevisionStateError("This revision has no edits to apply");
    }

    const { candidateProfileId, sourceResumeId } = revision;

    // Re-checked here inside the transaction that activates: a resume uploaded
    // mid-revision would make this draft describe a document no longer live.
    const [source] = await transaction
      .select({ isActive: resume.isActive })
      .from(resume)
      .where(eq(resume.id, sourceResumeId))
      .limit(1);
    if (!source) throw new NotFoundError(`No resume ${sourceResumeId}`);
    if (!source.isActive) throw new ResumeRevisionStaleError();

    const [sourceExperiences, sourceSkills] = await Promise.all([
      findResumeExperiences({ resumeId: sourceResumeId, database: transaction }),
      findResumeSkills({ resumeId: sourceResumeId, database: transaction }),
    ]);

    const diff = diffResumeExperiences({
      sourceExperiences: sourceExperiences.map(toSourceExperience),
      draftExperiences: draft.experiences,
      sourceSkillNames: sourceSkills.map((skill) => skill.name),
      draftSkillNames: draft.skills.map((skill) => skill.name),
    });

    const parsed = toParsedResumeFromDraft(draft);

    await transaction.insert(resume).values({
      id: input.newResumeId,
      candidateProfileId,
      storageKey: input.storageKey,
      originalFilename: input.originalFilename,
      contentType: RESUME_PDF_CONTENT_TYPE,
      byteSize: input.byteSize,
      extractedText: serializeParsedResumeText(parsed),
      summaryText: parsed.summary,
      parsedPayload: parsed,
      parseStatus: ResumeParseStatus.Parsed,
      parsedAt: new Date(),
      isActive: false,
    });

    const skills = toDistinctSkills(draft.skills).map((skill) => ({
      ...skill,
      resumeId: input.newResumeId,
    }));
    if (skills.length > 0) await transaction.insert(resumeSkill).values(skills);

    const education = draft.education.map((entry) => ({
      resumeId: input.newResumeId,
      institution: entry.institution,
      credential: entry.credential,
      fieldOfStudy: entry.fieldOfStudy,
      startedOn: toResumeDate(entry.startedOn),
      endedOn: toResumeDate(entry.endedOn),
    }));
    if (education.length > 0) {
      await transaction.insert(resumeEducation).values(education);
    }

    // Inserted fresh rather than diffed: no claim hangs off these tables, so
    // there is no id worth preserving the way an experience row's id is.
    const projects = draft.projects.map((project, index) => ({
      resumeId: input.newResumeId,
      name: project.name,
      description: project.description,
      url: project.url,
      startedOn: toResumeDate(project.startedOn),
      endedOn: toResumeDate(project.endedOn),
      displayOrder: index,
    }));
    if (projects.length > 0) {
      await transaction.insert(resumeProject).values(projects);
    }

    const certifications = draft.certifications.map((certification, index) => ({
      resumeId: input.newResumeId,
      name: certification.name,
      issuer: certification.issuer,
      issuedOn: toResumeDate(certification.issuedOn),
      credentialUrl: certification.credentialUrl,
      displayOrder: index,
    }));
    if (certifications.length > 0) {
      await transaction.insert(resumeCertification).values(certifications);
    }

    const links = draft.links.map((link, index) => ({
      resumeId: input.newResumeId,
      label: link.label,
      url: link.url,
      displayOrder: index,
    }));
    if (links.length > 0) {
      await transaction.insert(resumeLink).values(links);
    }

    // Ids are minted here so the new rows can be reported for scoped extraction.
    const replacedRows = diff.replacedExperiences.map((replaced) => ({
      id: crypto.randomUUID(),
      resumeId: input.newResumeId,
      companyName: replaced.draft.companyName,
      title: replaced.draft.title,
      startedOn: toResumeDate(replaced.draft.startedOn),
      endedOn: toResumeDate(replaced.draft.endedOn),
      isCurrent: replaced.draft.isCurrent,
      description: replaced.draft.description,
      displayOrder: replaced.displayOrder,
    }));
    if (replacedRows.length > 0) {
      await transaction.insert(resumeExperience).values(replacedRows);
    }

    // Re-pointed rather than re-inserted: the id survives, so the claims and
    // verdicts that cascade off it are preserved rather than re-extracted.
    for (const preserved of diff.preservedExperiences) {
      await transaction
        .update(resumeExperience)
        .set({
          resumeId: input.newResumeId,
          displayOrder: preserved.displayOrder,
        })
        .where(eq(resumeExperience.id, preserved.experienceId));
    }

    // Deactivate before activating: the partial unique index allows one active
    // resume per candidate, so the reverse order would conflict.
    await transaction
      .update(resume)
      .set({ isActive: false })
      .where(
        and(
          eq(resume.candidateProfileId, candidateProfileId),
          ne(resume.id, input.newResumeId),
        ),
      );
    await transaction
      .update(resume)
      .set({ isActive: true })
      .where(eq(resume.id, input.newResumeId));

    // Preserved claims move to the new resume so the extraction run's superseded
    // sweep keeps them; every claim still on the old resume is a dead claim.
    const preservedIds = diff.preservedExperiences.map(
      (preserved) => preserved.experienceId,
    );
    if (preservedIds.length > 0) {
      await transaction
        .update(profileClaim)
        .set({ resumeId: input.newResumeId })
        .where(
          and(
            eq(profileClaim.candidateProfileId, candidateProfileId),
            inArray(profileClaim.resumeExperienceId, preservedIds),
          ),
        );
    }
    if (!diff.isSkillSetChanged) {
      await transaction
        .update(profileClaim)
        .set({ resumeId: input.newResumeId })
        .where(
          and(
            eq(profileClaim.candidateProfileId, candidateProfileId),
            eq(profileClaim.resumeId, sourceResumeId),
            isNull(profileClaim.resumeExperienceId),
          ),
        );
    }

    const scopedExperienceIds = replacedRows.map((row) => row.id);
    const includeSkillClaims = diff.isSkillSetChanged;

    // Nothing changed that needs a model call, so mark the new resume's claims
    // complete now rather than waiting on an extraction run that finds no work.
    if (scopedExperienceIds.length === 0 && !includeSkillClaims) {
      await transaction
        .update(resume)
        .set({ claimsExtractedAt: new Date() })
        .where(eq(resume.id, input.newResumeId));
    }

    await transaction
      .update(resumeRevision)
      .set({
        status: ResumeRevisionStatus.Applied,
        appliedResumeId: input.newResumeId,
      })
      .where(eq(resumeRevision.id, input.revisionId));

    return { resumeId: input.newResumeId, scopedExperienceIds, includeSkillClaims };
  });
}
