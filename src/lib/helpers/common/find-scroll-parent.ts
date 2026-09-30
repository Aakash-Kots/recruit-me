// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The nearest ancestor that scrolls its own overflow, or the page's scrolling element when none does. */
export function findScrollParent(element: Element): Element {
  const parent = element.parentElement;
  if (parent === null)
    return document.scrollingElement ?? document.documentElement;
  const { overflowY } = window.getComputedStyle(parent);
  return overflowY === "auto" || overflowY === "scroll"
    ? parent
    : findScrollParent(parent);
}
