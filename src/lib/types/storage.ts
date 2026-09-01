// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A server-chosen key paired with the URL authorized to write to it. */
export type SignedObjectUpload = {
  key: string;
  uploadUrl: string;
};
