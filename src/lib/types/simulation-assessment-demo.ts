import type {
  SimulationAssessmentDemoCall,
  SimulationAssessmentDemoParam,
  SimulationAssessmentDemoStage,
} from "@/lib/enums/simulation-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Which screen the dev simulation demo shows, and the call state it opens on. */
export type SimulationAssessmentDemoScenario = {
  stage: SimulationAssessmentDemoStage;
  /** Read only while the attempt is in progress. */
  call: SimulationAssessmentDemoCall;
};

/** The dev simulation demo route's raw search params. */
export type SimulationAssessmentDemoSearchParams = Partial<
  Record<SimulationAssessmentDemoParam, string | string[]>
>;

/** A demo scenario and the instant it is rendered at, which every fixture date hangs off. */
export type BuildSimulationAssessmentDemoFixtureInput = {
  scenario: SimulationAssessmentDemoScenario;
  now: Date;
};

/** One labelled option of a simulation demo control, with the scenario choosing it produces. */
export type SimulationAssessmentDemoOption = {
  label: string;
  scenario: SimulationAssessmentDemoScenario;
  isSelected: boolean;
};

/** What building the demo call's opening state reads. */
export type BuildSimulationDemoCallStateInput = {
  call: SimulationAssessmentDemoCall;
  now: Date;
};
