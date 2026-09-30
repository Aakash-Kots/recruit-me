// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** How long a step waits for a target that mounts just after navigation or a click. */
export const GUIDED_TOUR_TARGET_WAIT_MS = 3000;

/** How long the spotlight takes to glide between steps and the tour to fade out. */
export const GUIDED_TOUR_TRANSITION_MS = 400;

/** The least time the tour steps aside after a click-to-advance target: long enough to fade out, and for whatever the click opened to settle in, before the next spotlight. */
export const GUIDED_TOUR_SETTLE_MS = 400;

/** How long a step's target must hold still before the spotlight glides to it, so a smooth scroll bringing it on screen has finished. */
export const GUIDED_TOUR_SCROLL_STILL_MS = 80;

/** The longest the spotlight waits on a smooth scroll before it glides regardless. */
export const GUIDED_TOUR_SCROLL_WAIT_MS = 1000;
