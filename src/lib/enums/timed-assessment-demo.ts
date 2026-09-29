// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// TS-only: also the `stage` search param of the dev demo route.
/** The candidate screens the dev timed-assessment demo can show, in the order a candidate meets them. */
export enum TimedAssessmentDemoStage {
  Invited = "invited",
  InvitedWithoutGithub = "invited_without_github",
  SettingUpRepository = "setting_up_repository",
  ProvisioningFailed = "provisioning_failed",
  AwaitingGithubInvite = "awaiting_github_invite",
  Ready = "ready",
  StartWindowClosed = "start_window_closed",
  InProgress = "in_progress",
  Submitted = "submitted",
  TimeExpired = "time_expired",
  Declined = "declined",
}

// TS-only: also the `time_left` search param of the dev demo route.
/** How much of the clock is left on the demo's running attempt, one per countdown stage. */
export enum TimedAssessmentDemoTimeLeft {
  /** The whole limit, as just after Start. */
  Full = "full",
  Plenty = "plenty",
  Warning = "warning",
  Urgent = "urgent",
  AlmostUp = "almost_up",
}

/** The search params the dev timed-assessment demo reads its scenario from. */
export enum TimedAssessmentDemoParam {
  Stage = "stage",
  TimeLeft = "time_left",
  Environment = "environment",
  Recording = "recording",
  FollowUp = "follow_up",
  AiKey = "ai_key",
}
