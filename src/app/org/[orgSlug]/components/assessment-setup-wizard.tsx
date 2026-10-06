"use client";

import { ArrowLeft, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  addWorkspaceRoleAssessment,
  saveWorkspaceRoleAssessment,
} from "@/app/org/[orgSlug]/actions";
import { AssessmentSetupSection } from "@/app/org/[orgSlug]/components/assessment-setup-section";
import { SimulationTestCallSheet } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-test-call-sheet";
import {
  ASSESSMENT_SETUP_CHAPTER_LABELS,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { SIMULATION_TIME_LIMIT_DEFAULT_MINUTES } from "@/lib/constants/simulations";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentKind,
  AssessmentSetupChapter,
  AssessmentSetupMode,
  AssessmentSetupStep,
  type CodeTaskType,
  RoleAssessmentCreateIntent,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { TourTarget } from "@/lib/enums/onboarding";
import { StatusTone } from "@/lib/enums/status";
import { createEmptyCodeTaskReference } from "@/lib/helpers/assessments/create-empty-code-task-reference";
import { findAssessmentSetupStepError } from "@/lib/helpers/assessments/find-assessment-setup-step-error";
import { findRoleAssessmentContentPublishBlocker } from "@/lib/helpers/assessments/find-role-assessment-content-publish-blocker";
import { listAssessmentSetupChapters } from "@/lib/helpers/assessments/list-assessment-setup-chapters";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { toRoleAssessmentSettings } from "@/lib/helpers/assessments/to-role-assessment-settings";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import { createSuccessCriterionDraft } from "@/lib/helpers/assessments/create-success-criterion-draft";
import { toRoleAssessmentSuccessCriteria } from "@/lib/helpers/assessments/to-role-assessment-success-criteria";
import { cn } from "@/lib/helpers/common/cn";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import { listSimulationExerciseGaps } from "@/lib/helpers/simulations/list-simulation-exercise-gaps";
import {
  type CodeTaskReference,
  codeTaskReferenceSchema,
  type RoleAssessmentSettings,
  roleAssessmentSettingsSchema,
  roleAssessmentSuccessCriteriaSchema,
  roleAssessmentTitleSchema,
  type VoiceCallExercise,
} from "@/lib/schemas";
import type {
  AssessmentSetupBriefDraft,
  RoleAssessmentSettingsDraft,
  SuccessCriterionDraft,
} from "@/lib/types/assessments";
import type { SavedRoleAssessmentContent } from "@/lib/types/roles";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shadcn-components/alert-dialog";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { AnimatedStepBody } from "@/shared-components/animated-step-body";
import { DotStepper } from "@/shared-components/dot-stepper";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { StickyActionFooter } from "@/shared-components/sticky-action-footer";
import { TourAnchor } from "@/shared-components/tour-anchor";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSetupWizardProps =
  | {
      mode: AssessmentSetupMode.Create;
      organizationId: string;
      workspaceName: string;
      orgSlug: string;
      roleId: string;
      /** Where Cancel goes. */
      cancelHref: string;
      heldAiKeyProviders: readonly AiKeyProvider[];
      aiKeySettingsHref: string;
    }
  | {
      mode: AssessmentSetupMode.Edit;
      organizationId: string;
      workspaceName: string;
      /** The assessment as last saved, which the form starts from and Discard returns to. */
      saved: SavedRoleAssessmentContent;
      heldAiKeyProviders: readonly AiKeyProvider[];
      aiKeySettingsHref: string;
    };

/** Everything the form edits, as one snapshot to compare against and reset to. */
type SetupFormValues = {
  title: string;
  exercise: VoiceCallExercise | null;
  brief: AssessmentSetupBriefDraft;
  /** A code assessment's grader reference; null for a general task or a simulation. */
  reference: CodeTaskReference | null;
  criteria: readonly SuccessCriterionDraft[];
  draft: RoleAssessmentSettingsDraft;
};

type ChapterCopy = {
  title: string;
  description: string;
};

type ChapterCopyInput = {
  mode: AssessmentSetupMode;
  chapter: AssessmentSetupChapter;
  kind: AssessmentKind;
};

type ChapterHeadingProps = ChapterCopy & {
  /** Sits beside the heading, such as a simulation's Test call. */
  action: ReactNode;
};

type SetupFooterProps = {
  mode: AssessmentSetupMode;
  /** Whether it ends in Publish: always when creating, and while an edited one is a draft. */
  isPublishing: boolean;
  isDirty: boolean;
  isFirst: boolean;
  isReview: boolean;
  isBusy: boolean;
  /** Which create button is waiting on the server; null when neither is. */
  pendingIntent: RoleAssessmentCreateIntent | null;
  /** What is wrong with the current page; null when it can move on. */
  chapterError: string | null;
  /** What is wrong with the name or settings; null when they can be saved. */
  saveError: string | null;
  /** Why it can't be published yet; null when it can. */
  publishBlocker: string | null;
  errorMessage: string | null;
  onCancel: () => void;
  onBack: () => void;
  onContinue: () => void;
  onSaveDraft: () => void;
};

type DiscardDialogProps = {
  mode: AssessmentSetupMode;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onDiscard: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SENT_ATTEMPTS_NOTE =
  "Attempts already sent keep the settings they went out with.";

const EMPTY_BRIEF: AssessmentSetupBriefDraft = {
  body: "",
  stackTags: [],
  templateRepositoryFullName: "",
};

const SAVE_SUCCESS_MESSAGES: Record<RoleAssessmentCreateIntent, string> = {
  [RoleAssessmentCreateIntent.Publish]: "Published, ready to send",
  [RoleAssessmentCreateIntent.SaveDraft]: "Saved as a draft",
};

const BRIEF_CHAPTER_COPY: Record<AssessmentKind, ChapterCopy> = {
  [AssessmentKind.Code]: {
    title: "Write the brief",
    description:
      "Candidates read this when they accept. You can keep editing it once it's published.",
  },
  [AssessmentKind.Simulation]: {
    title: "Set up the call",
    description:
      "Start from a template, then write what the candidate reads and what the caller knows.",
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The form as a saved assessment fills it. */
function toSetupFormValues({
  roleAssessment,
  body,
}: SavedRoleAssessmentContent): SetupFormValues {
  return {
    title: roleAssessment.title,
    exercise: roleAssessment.exercises?.[0] ?? null,
    brief: {
      body,
      stackTags: roleAssessment.stackTags,
      templateRepositoryFullName:
        roleAssessment.templateRepositoryFullName ?? "",
    },
    reference: roleAssessment.codeTaskReference,
    criteria: roleAssessment.successCriteria.map((criterion) =>
      createSuccessCriterionDraft(criterion),
    ),
    draft: toRoleAssessmentSettingsDraft(roleAssessment.settings),
  };
}

/** One string per form state, so two snapshots compare by value. */
function fingerprintSetupForm({
  title,
  exercise,
  brief,
  reference,
  criteria,
  draft,
}: SetupFormValues): string {
  return JSON.stringify({
    title: title.trim(),
    exercise,
    brief: { ...brief, body: brief.body.trim() },
    reference,
    successCriteria: toRoleAssessmentSuccessCriteria(criteria),
    settings: toRoleAssessmentSettings(draft),
  });
}

// Creating says what each page is for; editing warns that sent attempts don't change.
function describeChapterCopy({
  mode,
  chapter,
  kind,
}: ChapterCopyInput): ChapterCopy {
  const isCreate = mode === AssessmentSetupMode.Create;
  switch (chapter) {
    case AssessmentSetupChapter.Type:
      return {
        title: "What kind of assessment?",
        description: "This can't be changed once it's created.",
      };
    case AssessmentSetupChapter.Task:
      return {
        title: "What kind of task?",
        description:
          "The reviewer judges the work as this kind of task. This can't be changed once it's created.",
      };
    case AssessmentSetupChapter.Basics:
      return isCreate
        ? {
            title: "Set it up",
            description: "Name it and choose how candidates take it.",
          }
        : { title: "The basics", description: SENT_ATTEMPTS_NOTE };
    case AssessmentSetupChapter.Brief:
      return BRIEF_CHAPTER_COPY[kind];
    case AssessmentSetupChapter.Setup:
      return {
        title: "How they work and how it's judged",
        description: isCreate
          ? "Each starts on a sensible default. Change any you need."
          : SENT_ATTEMPTS_NOTE,
      };
    case AssessmentSetupChapter.Review:
      return isCreate
        ? {
            title: "Check it and publish",
            description:
              "Publish to start sending it, or save a draft to finish later.",
          }
        : { title: "Check it over", description: SENT_ATTEMPTS_NOTE };
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ChapterHeading({ title, description, action }: ChapterHeadingProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold text-balance">{title}</h2>
        <p className="text-muted-foreground text-sm text-pretty">
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}

// A draft, new or saved, walks the pages on Enter and ends on Publish, with
// Save as draft beside it; a published one saves from any page instead.
function SetupFooter({
  mode,
  isPublishing,
  isDirty,
  isFirst,
  isReview,
  isBusy,
  pendingIntent,
  chapterError,
  saveError,
  publishBlocker,
  errorMessage,
  onCancel,
  onBack,
  onContinue,
  onSaveDraft,
}: SetupFooterProps) {
  const canMoveOn = chapterError === null;
  const isCreate = mode === AssessmentSetupMode.Create;
  const canSave = !isBusy && saveError === null;

  const saveDraftButton =
    isPublishing && (isReview || !isCreate) ? (
      <Button
        type="button"
        variant="outline"
        disabled={!canSave || (!isCreate && !isDirty)}
        className="cursor-pointer"
        onClick={onSaveDraft}
      >
        {pendingIntent === RoleAssessmentCreateIntent.SaveDraft
          ? "Saving…"
          : "Save as draft"}
      </Button>
    ) : null;

  let primary: ReactNode;
  if (isPublishing && isReview) {
    primary = (
      <TourAnchor target={TourTarget.SetupPublish}>
        <PrimaryCtaButton
          type="submit"
          disabled={!canSave || publishBlocker !== null}
          className="cursor-pointer"
        >
          {pendingIntent === RoleAssessmentCreateIntent.Publish
            ? "Publishing…"
            : "Publish"}
        </PrimaryCtaButton>
      </TourAnchor>
    );
  } else if (isPublishing) {
    primary = (
      <PrimaryCtaButton
        type="submit"
        disabled={!canMoveOn}
        className="cursor-pointer"
      >
        Continue
      </PrimaryCtaButton>
    );
  } else {
    primary = (
      <>
        {isReview ? null : (
          <Button
            type="button"
            variant="outline"
            disabled={!canMoveOn}
            className="cursor-pointer"
            onClick={onContinue}
          >
            Continue
          </Button>
        )}
        <PrimaryCtaButton
          type="submit"
          disabled={!canSave || !isDirty || publishBlocker !== null}
          className="cursor-pointer"
        >
          {isBusy ? "Saving…" : "Save changes"}
        </PrimaryCtaButton>
      </>
    );
  }

  // A published assessment can't be saved into one that couldn't be sent, so
  // the reason shows from any page rather than only on the review.
  const saveBlocker = !isPublishing && isDirty ? publishBlocker : null;

  return (
    <StickyActionFooter
      notice={
        errorMessage === null && saveBlocker === null ? null : (
          <AlertBanner
            tone={errorMessage === null ? StatusTone.Amber : StatusTone.Red}
            icon={Warning}
          >
            {errorMessage ?? saveBlocker}
          </AlertBanner>
        )
      }
      leading={
        isCreate || isDirty ? (
          <Button
            type="button"
            variant="ghost"
            className="cursor-pointer"
            onClick={onCancel}
          >
            {isCreate ? "Cancel" : "Discard changes"}
          </Button>
        ) : null
      }
      actions={
        <>
          {isFirst ? null : (
            <Button
              type="button"
              variant="ghost"
              className="cursor-pointer"
              onClick={onBack}
            >
              <ArrowLeft aria-hidden />
              Back
            </Button>
          )}
          {saveDraftButton}
          {primary}
        </>
      }
    />
  );
}

function DiscardDialog({
  mode,
  isOpen,
  onOpenChange,
  onDiscard,
}: DiscardDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {mode === AssessmentSetupMode.Create
              ? "Discard this assessment?"
              : "Discard changes?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {mode === AssessmentSetupMode.Create
              ? "Nothing has been created yet, so everything entered here is lost."
              : "Everything goes back to how it was last saved."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">
            Keep editing
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="cursor-pointer"
            onClick={onDiscard}
          >
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Saving awaits the server, against the optimistic default: a create navigates
// to the id it returns, and a refused edit would otherwise lose what was typed.
/** The full-page assessment setup flow: a few pages of grouped questions under a row of dots, ending on a review. */
export function AssessmentSetupWizard(props: AssessmentSetupWizardProps) {
  const router = useRouter();
  const isCreate = props.mode === AssessmentSetupMode.Create;
  const isPublishing =
    isCreate ||
    props.saved.roleAssessment.status === RoleAssessmentStatus.Draft;

  const [baseline, setBaseline] = useState<SetupFormValues>(() =>
    isCreate
      ? {
          title: "",
          exercise: null,
          brief: EMPTY_BRIEF,
          reference: null,
          criteria: [],
          draft: toRoleAssessmentSettingsDraft(
            ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          ),
        }
      : toSetupFormValues(props.saved),
  );
  const [draft, setDraft] = useState(baseline.draft);
  const [title, setTitle] = useState(baseline.title);
  const [exercise, setExercise] = useState(baseline.exercise);
  const [brief, setBrief] = useState(baseline.brief);
  const [reference, setReference] = useState(baseline.reference);
  const [criteria, setCriteria] = useState(baseline.criteria);
  const codeTaskType = resolveCodeTaskType(draft.codeTaskType);
  const chapters = listAssessmentSetupChapters({
    kind: draft.kind,
    mode: props.mode,
    codeTaskType: draft.codeTaskType,
  });
  const steps = chapters.flatMap((layout) => layout.steps);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [reachedIndex, setReachedIndex] = useState(
    isCreate ? 0 : chapters.length - 1,
  );
  const [isReversed, setIsReversed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [pendingIntent, setPendingIntent] =
    useState<RoleAssessmentCreateIntent | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);

  const currentChapter = chapters[chapterIndex] ?? chapters[0];
  const isReview = currentChapter?.chapter === AssessmentSetupChapter.Review;
  // Parsing the draft here, rather than on the server alone, lets the footer hold
  // Continue and Save until the settings are valid.
  const parsedDraft = roleAssessmentSettingsSchema.safeParse(
    toRoleAssessmentSettings(draft),
  );
  const parsedTitle = roleAssessmentTitleSchema.safeParse(title);
  const settings = parsedDraft.success ? parsedDraft.data : null;
  const draftError = parsedDraft.success
    ? null
    : (parsedDraft.error.issues[0]?.message ?? "Check the settings above.");
  const titleError = parsedTitle.success
    ? null
    : (parsedTitle.error.issues[0]?.message ?? "Check the name above.");
  const successCriteria = toRoleAssessmentSuccessCriteria(criteria);
  const parsedCriteria =
    roleAssessmentSuccessCriteriaSchema.safeParse(successCriteria);
  const criteriaError = parsedCriteria.success
    ? null
    : (parsedCriteria.error.issues[0]?.message ?? "Check the criteria above.");
  const parsedReference = codeTaskReferenceSchema
    .nullable()
    .safeParse(reference);
  const referenceError = parsedReference.success
    ? null
    : (parsedReference.error.issues[0]?.message ??
      "Check the reference above.");

  // Only what a page edits holds it back, so going back past a later page that
  // is still half-done never strands the earlier ones.
  const findStepError = (step: AssessmentSetupStep): string | null => {
    if (step === AssessmentSetupStep.Name) return titleError;
    if (step === AssessmentSetupStep.Scenario && exercise === null) {
      return "Pick a template or start blank.";
    }
    if (step === AssessmentSetupStep.Criteria) return criteriaError;
    if (step === AssessmentSetupStep.Reference) return referenceError;
    if (step === AssessmentSetupStep.Review || parsedDraft.success)
      return draftError;
    return findAssessmentSetupStepError({
      issues: parsedDraft.error.issues,
      step,
      steps,
    });
  };
  const chapterError =
    currentChapter?.steps.map(findStepError).find((error) => error !== null) ??
    null;
  const publishBlocker =
    settings === null
      ? null
      : findRoleAssessmentContentPublishBlocker({
          kind: settings.kind,
          body: brief.body,
          exercises: exercise === null ? null : [exercise],
          timeLimitMinutes: settings.timeLimitMinutes,
          codeTaskType: settings.codeTaskType,
          codeTaskReference: reference,
          templateRepositoryFullName:
            brief.templateRepositoryFullName === ""
              ? null
              : brief.templateRepositoryFullName,
        });
  const isDirty =
    fingerprintSetupForm({
      title,
      exercise,
      brief,
      reference,
      criteria,
      draft,
    }) !== fingerprintSetupForm(baseline);

  // Syncs with the browser's own unload prompt, which React can't reach.
  useEffect(() => {
    if (!isDirty || isBusy) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, isBusy]);

  function resetForm(values: SetupFormValues) {
    setTitle(values.title);
    setExercise(values.exercise);
    setBrief(values.brief);
    setReference(values.reference);
    setCriteria(values.criteria);
    setDraft(values.draft);
    setErrorMessage(null);
  }

  function moveTo(index: number) {
    if (chapters[index] === undefined || index === chapterIndex) return;
    setIsReversed(index < chapterIndex);
    setReachedIndex((previous) => Math.max(previous, index));
    setErrorMessage(null);
    setChapterIndex(index);
  }

  function goTo(index: number) {
    if (index > chapterIndex && chapterError !== null) return;
    moveTo(index);
  }

  // A different kind starts from that kind's defaults and a new page list, so
  // the pages past this one are walked again rather than jumped to.
  function handleKindPick(kind: AssessmentKind) {
    const nextIndex = chapterIndex + 1;
    if (kind !== draft.kind) {
      setDraft(
        toRoleAssessmentSettingsDraft(
          kind === AssessmentKind.Simulation
            ? ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS
            : ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        ),
      );
      setExercise(null);
      setBrief(EMPTY_BRIEF);
      setReference(null);
      setCriteria([]);
      setReachedIndex(nextIndex);
    } else {
      setReachedIndex((previous) => Math.max(previous, nextIndex));
    }
    setIsReversed(false);
    setErrorMessage(null);
    setChapterIndex(nextIndex);
  }

  // A different type starts a blank reference of its own shape; the brief and
  // criteria carry over, since they don't depend on the type.
  function handleTaskTypePick(nextType: CodeTaskType) {
    if (nextType !== codeTaskType) {
      setDraft((previous) => ({ ...previous, codeTaskType: nextType }));
      setReference(createEmptyCodeTaskReference(nextType));
    }
    moveTo(chapterIndex + 1);
  }

  function handleFailure(message: string) {
    setErrorMessage(message);
    setIsBusy(false);
    setPendingIntent(null);
  }

  async function create(
    validSettings: RoleAssessmentSettings,
    intent: RoleAssessmentCreateIntent,
  ) {
    if (props.mode !== AssessmentSetupMode.Create) return;
    setIsBusy(true);
    setPendingIntent(intent);
    setErrorMessage(null);
    try {
      const result = await addWorkspaceRoleAssessment({
        organizationId: props.organizationId,
        roleId: props.roleId,
        title: title.trim(),
        settings: validSettings,
        exercises: exercise === null ? null : [exercise],
        successCriteria,
        codeTaskReference: reference,
        body: brief.body,
        stackTags: [...brief.stackTags],
        templateRepositoryFullName:
          brief.templateRepositoryFullName === ""
            ? null
            : brief.templateRepositoryFullName,
        intent,
      });
      if (!result.ok) {
        handleFailure(result.error.message);
        return;
      }
      toast.success(SAVE_SUCCESS_MESSAGES[intent]);
      router.push(
        buildOrgRoleAssessmentRoute({
          slug: props.orgSlug,
          roleId: props.roleId,
          roleAssessmentId: result.data.id,
        }),
      );
    } catch {
      handleFailure(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    }
  }

  // The form takes back what the server saved, so the next comparison is
  // against that rather than what was typed.
  async function save(
    validSettings: RoleAssessmentSettings,
    intent: RoleAssessmentCreateIntent,
  ) {
    if (props.mode !== AssessmentSetupMode.Edit) return;
    setIsBusy(true);
    setPendingIntent(intent);
    setErrorMessage(null);
    try {
      const result = await saveWorkspaceRoleAssessment({
        organizationId: props.organizationId,
        roleAssessmentId: props.saved.roleAssessment.id,
        title: title.trim(),
        body: brief.body,
        stackTags: [...brief.stackTags],
        templateRepositoryFullName:
          brief.templateRepositoryFullName === ""
            ? null
            : brief.templateRepositoryFullName,
        exercises: exercise === null ? undefined : [exercise],
        successCriteria,
        codeTaskReference: reference,
        settings: validSettings,
        publish: intent === RoleAssessmentCreateIntent.Publish,
      });
      if (!result.ok) {
        handleFailure(result.error.message);
        return;
      }
      const savedValues = toSetupFormValues(result.data);
      setBaseline(savedValues);
      resetForm(savedValues);
      setIsBusy(false);
      setPendingIntent(null);
      toast.success(
        isPublishing ? SAVE_SUCCESS_MESSAGES[intent] : "Changes saved",
      );
    } catch {
      handleFailure(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    }
  }

  function submit(intent: RoleAssessmentCreateIntent) {
    if (settings === null || isBusy) return;
    if (isCreate) void create(settings, intent);
    else void save(settings, intent);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (chapterError !== null || isBusy) return;
    if (isPublishing && !isReview) {
      goTo(chapterIndex + 1);
      return;
    }
    if (titleError === null && publishBlocker === null) {
      submit(
        isPublishing
          ? RoleAssessmentCreateIntent.Publish
          : RoleAssessmentCreateIntent.SaveDraft,
      );
    }
  }

  function handleCancel() {
    if (isDirty) setIsDiscardOpen(true);
    else if (isCreate) router.push(props.cancelHref);
  }

  function handleDiscard() {
    if (isCreate) router.push(props.cancelHref);
    else resetForm(baseline);
  }

  if (currentChapter === undefined) return null;

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col">
      <DotStepper
        label="Assessment setup"
        items={chapters.map((layout) => ({
          key: layout.chapter,
          label: ASSESSMENT_SETUP_CHAPTER_LABELS[layout.chapter],
        }))}
        currentIndex={chapterIndex}
        reachedIndex={reachedIndex}
        canGoForward={chapterError === null}
        onSelect={goTo}
      />

      <div
        className={cn(
          "mx-auto mt-8 w-full flex-1 max-w-2xl",
          currentChapter.chapter === AssessmentSetupChapter.Brief &&
            "max-w-3xl",
          currentChapter.chapter === AssessmentSetupChapter.Task && "max-w-5xl",
        )}
      >
        <AnimatedStepBody
          stepKey={currentChapter.chapter}
          isReversed={isReversed}
        >
          <div className="flex flex-col gap-8">
            <ChapterHeading
              {...describeChapterCopy({
                mode: props.mode,
                chapter: currentChapter.chapter,
                kind: draft.kind,
              })}
              action={
                !isCreate &&
                exercise !== null &&
                settings !== null &&
                currentChapter.chapter === AssessmentSetupChapter.Brief ? (
                  <SimulationTestCallSheet
                    organizationId={props.organizationId}
                    roleAssessmentId={props.saved.roleAssessment.id}
                    exercise={exercise}
                    isDisabled={
                      listSimulationExerciseGaps({
                        exercise,
                        timeLimitMinutes:
                          settings.timeLimitMinutes ??
                          SIMULATION_TIME_LIMIT_DEFAULT_MINUTES,
                      }).length > 0
                    }
                  />
                ) : null
              }
            />
            {currentChapter.steps.map((step) => (
              <AssessmentSetupSection
                key={step}
                step={step}
                mode={props.mode}
                error={findStepError(step)}
                organizationId={props.organizationId}
                roleId={
                  isCreate ? props.roleId : props.saved.roleAssessment.roleId
                }
                workspaceName={props.workspaceName}
                draft={draft}
                settings={settings}
                title={title}
                exercise={exercise}
                brief={brief}
                reference={reference}
                criteria={criteria}
                successCriteria={successCriteria}
                savedFormat={
                  isCreate ? null : props.saved.roleAssessment.settings.format
                }
                heldAiKeyProviders={props.heldAiKeyProviders}
                aiKeySettingsHref={props.aiKeySettingsHref}
                reviewedChapters={chapters.filter(
                  (layout) => layout.chapter !== AssessmentSetupChapter.Review,
                )}
                publishBlocker={isPublishing ? publishBlocker : null}
                onDraftChange={setDraft}
                onTitleChange={setTitle}
                onKindPick={handleKindPick}
                onTaskTypePick={handleTaskTypePick}
                onReferenceChange={setReference}
                onExerciseChange={setExercise}
                onBriefChange={(update) =>
                  setBrief((previous) => ({ ...previous, ...update }))
                }
                onCriteriaChange={setCriteria}
                onEditChapter={(chapter) =>
                  goTo(
                    chapters.findIndex((layout) => layout.chapter === chapter),
                  )
                }
              />
            ))}
          </div>
        </AnimatedStepBody>
      </div>

      <SetupFooter
        mode={props.mode}
        isPublishing={isPublishing}
        isDirty={isDirty}
        isFirst={chapterIndex === 0}
        isReview={isReview}
        isBusy={isBusy}
        pendingIntent={pendingIntent}
        chapterError={chapterError}
        saveError={titleError ?? draftError}
        publishBlocker={publishBlocker}
        errorMessage={errorMessage}
        onCancel={handleCancel}
        onBack={() => goTo(chapterIndex - 1)}
        onContinue={() => goTo(chapterIndex + 1)}
        onSaveDraft={() => {
          if (titleError === null) submit(RoleAssessmentCreateIntent.SaveDraft);
        }}
      />

      <DiscardDialog
        mode={props.mode}
        isOpen={isDiscardOpen}
        onOpenChange={setIsDiscardOpen}
        onDiscard={handleDiscard}
      />
    </form>
  );
}
