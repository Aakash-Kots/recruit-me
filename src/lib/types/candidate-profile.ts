// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The hand-entered self-description fields, each null until the candidate sets it. */
export type CandidateProfileDetails = {
  headline: string | null;
  location: string | null;
  yearsExperience: number | null;
};

/** Whether each thing a strong profile needs is present, fed to the meter. */
export type ProfileCompletenessSignals = {
  hasGithubConnection: boolean;
  hasActiveResume: boolean;
  hasSkills: boolean;
  hasEducation: boolean;
  isSearchable: boolean;
};

/** One item on the profile-completeness checklist. */
export type ProfileCompletenessStep = {
  label: string;
  isComplete: boolean;
};

/** The completeness checklist plus its rolled-up progress. */
export type ProfileCompleteness = {
  steps: ProfileCompletenessStep[];
  completedCount: number;
  totalCount: number;
  percentComplete: number;
};
