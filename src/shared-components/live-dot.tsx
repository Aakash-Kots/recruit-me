// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A small green dot marking work in flight, announced as "Live" to screen readers. */
export function LiveDot() {
  return (
    <>
      <span aria-hidden className="bg-primary ring-accent size-1.75 shrink-0 rounded-full ring-3" />
      <span className="sr-only">Live</span>
    </>
  );
}
