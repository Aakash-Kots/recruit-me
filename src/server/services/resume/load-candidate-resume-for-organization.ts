import { and, eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { roleCandidate, resume } from "@/server/db/schema";
import type {
  ResumeCertification,
  ResumeEducation,
  ResumeExperience,
  ResumeLink,
  ResumeProject,
  ResumeSkill,
} from "@/server/db/types";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { findResumeCertifications } from "@/server/services/resume/find-resume-certifications";
import { findResumeEducation } from "@/server/services/resume/find-resume-education";
import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { findResumeLinks } from "@/server/services/resume/find-resume-links";
import { findResumeProjects } from "@/server/services/resume/find-resume-projects";
import { findResumeSkills } from "@/server/services/resume/find-resume-skills";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCandidateResumeForOrganizationInput = {
  organizationId: string;
  actorUserId: string;
  candidateProfileId: string;
  database?: DbOrTransaction;
};

/** A tracked candidate's active resume as structured sections. */
export type OrganizationCandidateResume = {
  originalFilename: string;
  /** The candidate's own opening paragraph, or null when the resume has none. */
  summaryText: string | null;
  experiences: ResumeExperience[];
  education: ResumeEducation[];
  skills: ResumeSkill[];
  projects: ResumeProject[];
  certifications: ResumeCertification[];
  links: ResumeLink[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The same gate as the resume file itself: the section readers are keyed by resume id
// alone, so the role candidate join is what keeps another workspace's candidate out.
/** A tracked candidate's parsed resume, throwing if this workspace may not read it. */
export async function loadCandidateResumeForOrganization({
  organizationId,
  actorUserId,
  candidateProfileId,
  database = dbRead,
}: LoadCandidateResumeForOrganizationInput): Promise<OrganizationCandidateResume> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [row] = await database
    .select({
      id: resume.id,
      originalFilename: resume.originalFilename,
      summaryText: resume.summaryText,
    })
    .from(resume)
    .innerJoin(roleCandidate, eq(roleCandidate.candidateProfileId, resume.candidateProfileId))
    .where(
      and(
        eq(resume.candidateProfileId, candidateProfileId),
        eq(resume.isActive, true),
        eq(roleCandidate.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (!row) throw new NotFoundError("Resume not found");

  const [experiences, education, skills, projects, certifications, links] =
    await Promise.all([
      findResumeExperiences({ resumeId: row.id, database }),
      findResumeEducation({ resumeId: row.id, database }),
      findResumeSkills({ resumeId: row.id, database }),
      findResumeProjects({ resumeId: row.id, database }),
      findResumeCertifications({ resumeId: row.id, database }),
      findResumeLinks({ resumeId: row.id, database }),
    ]);

  return {
    originalFilename: row.originalFilename,
    summaryText: row.summaryText,
    experiences,
    education,
    skills,
    projects,
    certifications,
    links,
  };
}
