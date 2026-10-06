// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `role_assessment_status` pgEnum in schema.ts.
/** Whether a role assessment can be sent to a candidate. */
export enum RoleAssessmentStatus {
  Draft = "draft",
  Active = "active",
  Archived = "archived",
}

// Mirrors the `assessment_status` pgEnum in schema.ts.
/** The lifecycle of an issued assessment, from invitation to a terminal state. */
export enum AssessmentStatus {
  Invited = "invited",
  Accepted = "accepted",
  Ready = "ready",
  InProgress = "in_progress",
  Submitted = "submitted",
  Completed = "completed",
  Declined = "declined",
  Expired = "expired",
  Cancelled = "cancelled",
}

// Mirrors the `assessment_repository_status` pgEnum in schema.ts.
/** Where the provisioned repository stands: created, joined, frozen, or archived. */
export enum AssessmentRepositoryStatus {
  Provisioned = "provisioned",
  CollaboratorAccepted = "collaborator_accepted",
  Frozen = "frozen",
  Archived = "archived",
}

// Mirrors the `pull_request_state` pgEnum in schema.ts.
/** Where a pull request stands, with merged distinguished from merely closed. */
export enum PullRequestState {
  Open = "open",
  Closed = "closed",
  Merged = "merged",
}

// Mirrors the `pull_request_review_state` pgEnum in schema.ts.
/** The verdict a submitted pull request review carries. */
export enum PullRequestReviewState {
  Approved = "approved",
  ChangesRequested = "changes_requested",
  Commented = "commented",
  Dismissed = "dismissed",
}

// Mirrors the `check_run_status` pgEnum in schema.ts.
/** How far along a CI check run is. */
export enum CheckRunStatus {
  Queued = "queued",
  InProgress = "in_progress",
  Completed = "completed",
}

// Mirrors the `check_run_conclusion` pgEnum in schema.ts.
/** What a completed CI check run concluded. */
export enum CheckRunConclusion {
  Success = "success",
  Failure = "failure",
  Neutral = "neutral",
  Cancelled = "cancelled",
  TimedOut = "timed_out",
  ActionRequired = "action_required",
  Skipped = "skipped",
  Stale = "stale",
}

// TS-only: a read-time bucketing of pull request sizes, not a stored column.
/** The half-open line-count bands the size distribution is drawn from. */
export enum PullRequestSizeBucket {
  UnderOneHundred = "under_one_hundred",
  OneHundredToFourHundred = "one_hundred_to_four_hundred",
  FourHundredToOneThousand = "four_hundred_to_one_thousand",
  OverOneThousand = "over_one_thousand",
}

// TS-only: derived from the latest check run per name at a pull request's head.
/** The single CI verdict shown against one pull request. */
export enum PullRequestCiVerdict {
  Passing = "passing",
  Failing = "failing",
  Running = "running",
  NoRuns = "no_runs",
}

// Numeric because `assessment.disclosure_version` is an integer column: the
// version a candidate accepted under decides what the dashboard may return.
/** Which version of the visibility disclosure an assessment was accepted under. */
export enum AssessmentDisclosureVersion {
  V1 = 1,
  V2 = 2,
  V3 = 3,
  V4 = 4,
  V5 = 5,
  V6 = 6,
  V7 = 7,
  V8 = 8,
  V9 = 9,
  V10 = 10,
}

// Mirrors the `assessment_kind` pgEnum in schema.ts.
/** What an assessment is: a repo the candidate codes in, or a role-play inside Telos. */
export enum AssessmentKind {
  Code = "code",
  Simulation = "simulation",
}

// Mirrors the `code_task_type` pgEnum in schema.ts.
/** What kind of coding work a code assessment asks for; null on a row reads as General. */
export enum CodeTaskType {
  Greenfield = "greenfield",
  ExtendCodebase = "extend_codebase",
  BugFix = "bug_fix",
  Refactor = "refactor",
  Performance = "performance",
  General = "general",
}

// Mirrors the `assessment_environment` pgEnum in schema.ts.
/** Where a candidate does the work: their own machine, or their own instrumented harness. */
export enum AssessmentEnvironment {
  Local = "local",
  OwnHarness = "own_harness",
}

// Mirrors the `assessment_format` pgEnum in schema.ts.
/** How the candidate's time is bounded: days to submit, or a fixed clock from Start. */
export enum AssessmentFormat {
  TakeHome = "take_home",
  Timed = "timed",
}

// TS-only: also the `step` search param a settings link opens on.
/** The screens of the assessment setup flow; each mode walks its own ordered subset. */
export enum AssessmentSetupStep {
  Name = "name",
  Type = "type",
  TaskType = "task_type",
  Scenario = "scenario",
  Format = "format",
  Timing = "timing",
  Brief = "brief",
  Reference = "reference",
  Criteria = "criteria",
  Environment = "environment",
  Evals = "evals",
  AiKeys = "ai_keys",
  FollowUp = "follow_up",
  Review = "review",
}

// TS-only: one page of the setup flow and its dot in the stepper.
/** The pages of the assessment setup flow, each holding one or more setup steps. */
export enum AssessmentSetupChapter {
  Type = "type",
  Task = "task",
  Basics = "basics",
  Brief = "brief",
  Setup = "setup",
  Review = "review",
}

// TS-only: what the last page of creating an assessment does with it.
/** Whether a new role assessment is kept as a draft or made active as it is created. */
export enum RoleAssessmentCreateIntent {
  SaveDraft = "save_draft",
  Publish = "publish",
}

// TS-only: Brief and Terms are client state before Accept; SetUp is only ever
// shown as what comes next, since after Accept the server status takes over.
/** The steps a candidate walks from an invitation to starting the work. */
export enum AssessmentInvitationStep {
  Brief = "brief",
  Terms = "terms",
  SetUp = "set_up",
}

// TS-only: creating walks a name step first; editing saves from any step.
/** Whether the assessment setup flow is creating a new assessment or editing one. */
export enum AssessmentSetupMode {
  Create = "create",
  Edit = "edit",
}

// Mirrors the `assessment_collection_reason` pgEnum in schema.ts.
/** Who collected a submission: the candidate's own submit, or the deadline job at time-up. */
export enum AssessmentCollectionReason {
  Submitted = "submitted",
  TimeExpired = "time_expired",
}

// TS-only: what a deadline or start-window job decided on waking, never stored.
/** Whether a waking deadline job should act on the row it was scheduled for. */
export enum AssessmentDeadlineJobDecision {
  /** The row no longer matches the event: not timed, or its deadline moved. */
  Stale = "stale",
  /** Someone else already moved the row on. */
  AlreadySettled = "already_settled",
  /** Woke early; the deadline plus grace has not passed yet. */
  NotYetDue = "not_yet_due",
  Act = "act",
}

// TS-only: which job an ops re-send restarts for a row that slipped through.
/** The two jobs that close a timed assessment on time. */
export enum AssessmentDeadlineJob {
  /** Collects an in-progress row at its due date. */
  EnforceDeadline = "enforce_deadline",
  /** Expires a row nobody started by its start-by. */
  ExpireUnstarted = "expire_unstarted",
}

/** Sub-pages nested under one business assessment, as the last path segment of each. */
export enum AssessmentView {
  Events = "events",
}

// TS-only: the same dashboard builder serves both sides, but the workbench mirror
// resolves differently — a candidate must not see live signals mid-assessment.
/** Who a resolved assessment dashboard is being built for. */
export enum DashboardAudience {
  Business = "business",
  Candidate = "candidate",
}

// Mirrors the `assessment_invitation_resolution` pgEnum in schema.ts.
/** How an invitation's recipient became this candidate's user. */
export enum AssessmentInvitationResolution {
  RoleCandidate = "role_candidate",
  EmailUser = "email_user",
  EmailGuest = "email_guest",
}

// TS-only: derived from an assessment's status and its two deadlines, never stored.
/** Which deadline, if any, now blocks an assessment's next move. */
export enum AssessmentClockState {
  OnTime = "on_time",
  InvitationExpired = "invitation_expired",
  DeadlinePassed = "deadline_passed",
}

// TS-only: derived from a timed assessment's status, start window, GitHub access
// and recording.
/** Whether a candidate can press Start on a timed assessment now, and if not, why. */
export enum AssessmentStartEligibility {
  Eligible = "eligible",
  /** Not in `ready`: not provisioned yet, already started, or closed. */
  NotReady = "not_ready",
  StartWindowClosed = "start_window_closed",
  /** Ready, but GitHub doesn't list them as a collaborator yet. */
  AwaitingGithubInvite = "awaiting_github_invite",
  /** Otherwise startable, but the attempt records and no take is capturing yet. */
  RecordingNotLive = "recording_not_live",
}

/** Which half of the candidate's assessments list is showing, held in `?state=`. */
export enum AssessmentListState {
  Open = "open",
  Closed = "closed",
}

// TS-only: derived from a timed assessment's due date and the server's clock.
/** How close a running timed assessment is to time-up, which decides its countdown's message. */
export enum AssessmentCountdownStage {
  Running = "running",
  Warning = "warning",
  Urgent = "urgent",
  TimeUp = "time_up",
}

/** Where a candidate's Submit stands: idle, saving the recording's last segments, submitting, or accepted. */
export enum SubmitAssessmentPhase {
  Idle = "idle",
  SavingRecording = "saving_recording",
  Submitting = "submitting",
  /** The server took the submission; the scene plays its delivered beat before the page refreshes. */
  Submitted = "submitted",
}

// TS-only: the scripted beats of the submission scene, never stored.
/** The beats the submission scene plays through, in order, while the candidate's work is submitted. */
export enum AssessmentSubmissionBeat {
  SavingRecording = "saving_recording",
  Gathering = "gathering",
  Sealing = "sealing",
  Sending = "sending",
  Delivered = "delivered",
}

// TS-only: derived from an assessment's status, never stored.
/** Which deadline an assessment's time bar measures, and whether it is still running. */
export enum AssessmentTimeWindowKind {
  /** Invited, counting down to the invitation's expiry. */
  Invitation = "invitation",
  /** Accepted or in progress, counting down to the due date. */
  Working = "working",
  /** Submitted, frozen at the moment the work came in. */
  Delivered = "delivered",
}

// TS-only: the values double as the side sheet's search-param values.
/** One section of the business assessment detail page. */
export enum AssessmentDetailSection {
  /** Code only: the review's verdict on each pinned success criterion. */
  Outcomes = "outcomes",
  Delivered = "delivered",
  WorkingWithAi = "working-with-ai",
  Recording = "recording",
  FollowUp = "follow-up",
  /** Evals are tabs of the page itself now, so this only names old sheet links. */
  Evals = "evals",
}

// TS-only: whether an answer card draws its answer or a single waiting line.
/** How one answer card on the assessment detail page's overview renders. */
export enum AssessmentAnswerCardVariant {
  /** Has something to show: an answer line, a pill, a visual, and details. */
  Content = "content",
  /** Nothing yet: one line saying when it will fill. */
  Pending = "pending",
}

// TS-only: derived from status, the invitation clock and `submittedAt`, never stored.
/** Where one assessment of a brief's cohort ended up, or where it stands now. */
export enum BriefFunnelOutcome {
  Declined = "declined",
  /** Still `invited`, but the invitation's `expiresAt` has passed. */
  InvitationLapsed = "invitation_lapsed",
  ExpiredUncollected = "expired_uncollected",
  CancelledBeforeCollection = "cancelled_before_collection",
  AwaitingAccept = "awaiting_accept",
  /** Timed only: accepted, not yet started. */
  AwaitingStart = "awaiting_start",
  Working = "working",
  /** `submittedAt` is set, whatever the status is now. */
  Collected = "collected",
}

// TS-only: the values double as the Insights list's `?segment=` values.
/** One segment of a brief's assessment list on its Insights tab. */
export enum BriefCohortSegment {
  Collected = "collected",
  InProgress = "in_progress",
  DidNotFinish = "did_not_finish",
}

/** Sub-pages nested under one role assessment, as the last path segment of each. */
export enum RoleAssessmentView {
  Candidates = "candidates",
  Insights = "insights",
}

// TS-only: the search params a brief's Insights tab keeps its state in.
/** One search param of a brief's Insights tab. */
export enum BriefInsightsSearchParam {
  Version = "version",
  Segment = "segment",
  Sort = "sort",
}

// TS-only: the dialog is one component behind a page button, a grid cell link
// and a search card control, which each need a different weight of opener.
/** How the issue-assessment dialog's opening control looks. */
export enum IssueAssessmentTrigger {
  Primary = "primary",
  Outline = "outline",
  Inline = "inline",
  HeaderIcon = "header_icon",
  RowIcon = "row_icon",
}

// TS-only: a role candidate already exists on the role candidate and person pages and the grid;
// from search the role may not hold the candidate yet.
/** What an assessment is issued against: an existing role candidate, or a role and candidate. */
export enum IssueAssessmentTargetKind {
  RoleCandidate = "role_candidate",
  Role = "role",
}

// TS-only: the canonical `##` sections a brief body is written in. The body stays
// one Markdown string; these name the headings the editor and copilot write.
/** One canonical section of a brief body. */
export enum BriefSection {
  WhatToBuild = "what_to_build",
  OutOfScope = "out_of_scope",
  WhatToSubmit = "what_to_submit",
  WhatWeLookAt = "what_we_look_at",
}

// TS-only: advisory, never a gate. Only an empty body blocks making a brief active.
/** One item on a brief's readiness checklist. */
export enum BriefReadinessCheck {
  Title = "title",
  WhatToBuild = "what_to_build",
  WhatToSubmit = "what_to_submit",
  WhatWeLookAt = "what_we_look_at",
}

// TS-only: whether candidates start from an empty repository or a template.
/** What a brief's provisioned repository starts from. */
export enum BriefRepositorySource {
  Blank = "blank",
  Template = "template",
}

// TS-only: live progress kept in Redis for the setup screen, never persisted.
/** The steps of provisioning an assessment repository, in the order they run. */
export enum AssessmentProvisioningStep {
  CreatingRepository = "creating_repository",
  WritingBrief = "writing_brief",
  WritingCaptureSettings = "writing_capture_settings",
  InvitingCandidate = "inviting_candidate",
  Finishing = "finishing",
}

// TS-only: how a provisioning run stands, as its live progress reports it.
/** Whether a provisioning run is still going, finished, or gave up. */
export enum AssessmentProvisioningOutcome {
  Running = "running",
  Succeeded = "succeeded",
  Failed = "failed",
}

// TS-only: the SSE event names of the provisioning progress stream.
/** What a provisioning progress stream frame carries. */
export enum AssessmentProvisioningStreamEvent {
  /** The run's latest step, sent each time it changes. */
  Progress = "progress",
  /** The assessment left the setting-up state, so the page should re-read it. */
  Settled = "settled",
}

// TS-only: where the setup screen's subscription to the progress stream stands.
/** Whether the setup screen is still listening, was told the run settled, or gave up waiting. */
export enum AssessmentProvisioningStreamState {
  Open = "open",
  Settled = "settled",
  Stalled = "stalled",
}

// TS-only: how one step reads on the repository setup screen.
/** Whether a provisioning step is behind, underway, stuck, or still to come on the setup screen. */
export enum AssessmentProvisioningStepState {
  Done = "done",
  Active = "active",
  Stalled = "stalled",
  Pending = "pending",
}
