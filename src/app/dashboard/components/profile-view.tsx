import { ProfileCompleteness } from "@/app/dashboard/components/profile-completeness";
import { ProfileEducation } from "@/app/dashboard/components/profile-education";
import { ProfileExperience } from "@/app/dashboard/components/profile-experience";
import { ProfileGithubSummary } from "@/app/dashboard/components/profile-github-summary";
import { ProfileHeader } from "@/app/dashboard/components/profile-header";
import { ProfileSkills } from "@/app/dashboard/components/profile-skills";
import { GithubLinkState } from "@/lib/enums/github";
import { computeProfileCompleteness } from "@/lib/helpers/candidate-profile/compute-profile-completeness";
import { requireUser } from "@/server/auth";
import { findCandidateProfileDetails } from "@/server/services/candidate-profile/find-candidate-profile-details";
import { findProfileResumeSections } from "@/server/services/candidate-profile/find-profile-resume-sections";
import { findProfileSearchability } from "@/server/services/candidate-profile/find-profile-searchability";
import { findGithubConnection } from "@/server/services/github/find-github-connection";
import { findGithubSummary } from "@/server/services/github/find-github-summary";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The fat candidate profile: identity, strength, and all ingested content. */
export async function ProfileView() {
  const user = await requireUser();

  const [details, connection, githubSummary, resumeSections, isSearchable] =
    await Promise.all([
      findCandidateProfileDetails({ userId: user.id }),
      findGithubConnection({ userId: user.id }),
      findGithubSummary({ userId: user.id }),
      findProfileResumeSections({ userId: user.id }),
      findProfileSearchability({ userId: user.id }),
    ]);

  const completeness = computeProfileCompleteness({
    hasGithubConnection: connection.state === GithubLinkState.Linked,
    hasActiveResume:
      resumeSections.experiences.length > 0 ||
      resumeSections.skills.length > 0 ||
      resumeSections.education.length > 0,
    hasSkills: resumeSections.skills.length > 0,
    hasEducation: resumeSections.education.length > 0,
    isSearchable,
  });

  // The checklist is a nudge toward what's missing, so it retires itself once
  // every step is done rather than lingering as a permanent all-green banner.
  const isProfileComplete =
    completeness.completedCount === completeness.totalCount;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <ProfileHeader name={user.name} email={user.email} details={details} />
      {isProfileComplete ? null : (
        <ProfileCompleteness completeness={completeness} />
      )}

      {/* CSS columns, not a fixed grid: the sections differ wildly in height, so
          masonry packs them tight where a 2-col grid would leave ragged gaps. */}
      <div className="gap-6 lg:columns-2 [&>*]:mb-6 [&>*]:break-inside-avoid">
        <ProfileExperience experiences={resumeSections.experiences} />
        <ProfileSkills skills={resumeSections.skills} />
        <ProfileGithubSummary summary={githubSummary} />
        <ProfileEducation education={resumeSections.education} />
      </div>
    </div>
  );
}
