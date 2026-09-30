// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which side of its target a tour popover opens on. */
export enum TourPlacement {
  Right = "right",
  /** Centred on the viewport rather than the target: for targets taller than the screen, like a whole page or a side pane. */
  Left = "left",
  /** Right of the target, centred on the viewport like `Left`: for a column taller than the screen. */
  RightCentred = "right-centred",
  Bottom = "bottom",
  BottomStart = "bottom-start",
  BottomEnd = "bottom-end",
}

/** How the viewer moves on from a tour step. */
export enum GuidedTourAdvance {
  /** The Next button; clicking the spotlit target ends the tour. */
  Next = "next",
  /** Clicking the spotlit target, which usually opens what the next step spotlights; there is no Next button. */
  TargetClick = "target_click",
}

/** How a guided tour ended, reported once per tour. */
export enum GuidedTourEndReason {
  /** The viewer pressed the last step's primary button. */
  Finished = "finished",
  /** The viewer pressed Esc or clicked the dimmed page. */
  Dismissed = "dismissed",
  /** The viewer clicked a spotlit target, usually to do what the step suggested. */
  TargetClicked = "target_clicked",
}
