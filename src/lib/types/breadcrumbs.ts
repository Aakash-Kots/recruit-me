// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One crumb in a breadcrumb trail; a null `href` marks the current page. */
export type BreadcrumbItem = {
  label: string;
  href: string | null;
};
