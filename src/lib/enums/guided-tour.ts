// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which side of its target a tour popover opens on. */
export enum TourPlacement {
  Right = "right",
  Bottom = "bottom",
  BottomStart = "bottom-start",
  BottomEnd = "bottom-end",
}

/** How a guided tour ended, reported once per tour. */
export enum GuidedTourEndReason {
  /** The viewer pressed the last step's primary button. */
  Finished = "finished",
  /** The viewer pressed Esc. */
  Dismissed = "dismissed",
  /** The viewer clicked a spotlit target, usually to do what the step suggested. */
  TargetClicked = "target_clicked",
}
