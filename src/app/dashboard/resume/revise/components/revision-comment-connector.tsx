"use client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionCommentConnectorProps = {
  /** Where the mark sits, measured from the top of the document container. */
  anchorTop: number;
  /** Where the card ended up after stacking pushed it away from its anchor. */
  cardTop: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONNECTOR_WIDTH = 24;

const CONNECTOR_CARD_INSET = 16;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A hairline elbow tying the focused card back to the text it is written about. */
export function RevisionCommentConnector({
  anchorTop,
  cardTop,
}: RevisionCommentConnectorProps) {
  const targetY = cardTop + CONNECTOR_CARD_INSET;
  const top = Math.min(anchorTop, targetY);
  const height = Math.max(1, Math.abs(targetY - anchorTop));
  const startY = anchorTop - top;
  const endY = targetY - top;

  return (
    <svg
      aria-hidden
      className="text-primary/40 pointer-events-none absolute hidden lg:block"
      style={{ left: -CONNECTOR_WIDTH, top, width: CONNECTOR_WIDTH, height }}
      viewBox={`0 0 ${CONNECTOR_WIDTH} ${height}`}
      preserveAspectRatio="none"
    >
      <path
        d={`M 0 ${startY} H ${CONNECTOR_WIDTH / 2} V ${endY} H ${CONNECTOR_WIDTH}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
