import { and, eq, gt, ne } from "drizzle-orm";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";
import { toCurrentParsedResume } from "@/lib/helpers/resume/to-current-parsed-resume";
import { toDistinctSkills } from "@/lib/helpers/resume/to-distinct-skills";
import { toResumeDate } from "@/lib/helpers/resume/to-resume-date";
import type { ParsedResume } from "@/lib/schemas";
import type { StoredResumeCounts } from "@/lib/types/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  resume,
  resumeCertification,
  resumeEducation,
  resumeExperience,
  resumeLink,
  resumeProject,
  resumeSkill,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreParsedResumeInput = {
  resumeId: string;
  candidateProfileId: string;
  parsed: ParsedResume;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Replace a resume's parsed rows and make it the candidate's live resume. The
 * whole thing is one transaction so a retry cannot leave duplicate experiences.
 */
export async function storeParsedResume(
  input: StoreParsedResumeInput,
): Promise<StoredResumeCounts> {
  const database = input.database ?? db;

  // Read through the shape guard first: a payload written before these sections
  // existed is missing them entirely, and a replayed persist would map undefined.
  const parsed = toCurrentParsedResume(input.parsed);

  const experiences = parsed.experiences.map((experience, index) => ({
    resumeId: input.resumeId,
    companyName: experience.companyName,
    title: experience.title,
    startedOn: toResumeDate(experience.startedOn),
    endedOn: toResumeDate(experience.endedOn),
    isCurrent: experience.isCurrent,
    description: experience.description,
    displayOrder: index,
  }));
  const skills = toDistinctSkills(
    parsed.skills.map((name) => ({ name })),
  ).map((skill) => ({
    ...skill,
    resumeId: input.resumeId,
  }));
  const education = parsed.education.map((entry) => ({
    resumeId: input.resumeId,
    institution: entry.institution,
    credential: entry.credential,
    fieldOfStudy: entry.fieldOfStudy,
    startedOn: toResumeDate(entry.startedOn),
    endedOn: toResumeDate(entry.endedOn),
  }));
  const projects = parsed.projects.map((project, index) => ({
    resumeId: input.resumeId,
    name: project.name,
    description: project.description,
    url: project.url,
    startedOn: toResumeDate(project.startedOn),
    endedOn: toResumeDate(project.endedOn),
    displayOrder: index,
  }));
  const certifications = parsed.certifications.map((certification, index) => ({
    resumeId: input.resumeId,
    name: certification.name,
    issuer: certification.issuer,
    issuedOn: toResumeDate(certification.issuedOn),
    credentialUrl: certification.credentialUrl,
    displayOrder: index,
  }));
  const links = parsed.links.map((link, index) => ({
    resumeId: input.resumeId,
    label: link.label,
    url: link.url,
    displayOrder: index,
  }));

  return database.transaction(async (transaction) => {
    const [current] = await transaction
      .select({ createdAt: resume.createdAt })
      .from(resume)
      .where(eq(resume.id, input.resumeId))
      .limit(1);
    if (!current) throw new NotFoundError(`No resume ${input.resumeId}`);

    // Checked inside the transaction that activates: a slow run for an older
    // upload must not take the active slot back from a newer one.
    const [newer] = await transaction
      .select({ id: resume.id })
      .from(resume)
      .where(
        and(
          eq(resume.candidateProfileId, input.candidateProfileId),
          ne(resume.id, input.resumeId),
          eq(resume.parseStatus, ResumeParseStatus.Parsed),
          gt(resume.createdAt, current.createdAt),
        ),
      )
      .limit(1);
    if (newer) {
      throw new ResumeSupersededError(
        `Resume ${newer.id} parsed after ${input.resumeId}`,
      );
    }

    // Deleting this resume's own rows first is what makes the step replay-safe:
    // ids are freshly generated, so a retried insert would otherwise double them.
    await transaction
      .delete(resumeExperience)
      .where(eq(resumeExperience.resumeId, input.resumeId));
    await transaction
      .delete(resumeSkill)
      .where(eq(resumeSkill.resumeId, input.resumeId));
    await transaction
      .delete(resumeEducation)
      .where(eq(resumeEducation.resumeId, input.resumeId));
    await transaction
      .delete(resumeProject)
      .where(eq(resumeProject.resumeId, input.resumeId));
    await transaction
      .delete(resumeCertification)
      .where(eq(resumeCertification.resumeId, input.resumeId));
    await transaction
      .delete(resumeLink)
      .where(eq(resumeLink.resumeId, input.resumeId));

    if (experiences.length > 0) {
      await transaction.insert(resumeExperience).values(experiences);
    }
    if (skills.length > 0) {
      await transaction.insert(resumeSkill).values(skills);
    }
    if (education.length > 0) {
      await transaction.insert(resumeEducation).values(education);
    }
    if (projects.length > 0) {
      await transaction.insert(resumeProject).values(projects);
    }
    if (certifications.length > 0) {
      await transaction.insert(resumeCertification).values(certifications);
    }
    if (links.length > 0) {
      await transaction.insert(resumeLink).values(links);
    }

    // Deactivate before activating: a partial unique index allows only one
    // active resume per candidate, so the reverse order would conflict.
    await transaction
      .update(resume)
      .set({ isActive: false })
      .where(
        and(
          eq(resume.candidateProfileId, input.candidateProfileId),
          ne(resume.id, input.resumeId),
        ),
      );

    await transaction
      .update(resume)
      .set({
        isActive: true,
        summaryText: parsed.summary,
        parseStatus: ResumeParseStatus.Parsed,
        parseError: null,
        parsedAt: new Date(),
      })
      .where(eq(resume.id, input.resumeId));

    return {
      experienceCount: experiences.length,
      skillCount: skills.length,
      educationCount: education.length,
      projectCount: projects.length,
      certificationCount: certifications.length,
      linkCount: links.length,
    };
  });
}
