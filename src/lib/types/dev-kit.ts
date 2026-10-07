// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One `/dev/kit` section as the side nav links to it. */
export type KitNavLink = {
  id: string;
  title: string;
};

/** A titled run of `/dev/kit` sections in the side nav. */
export type KitNavGroup = {
  title: string;
  links: KitNavLink[];
};
