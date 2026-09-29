// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** An overview row's detail line with its role after it, or the line alone when the role is unknown. */
export function appendRoleName(detail: string, roleName: string | undefined): string {
  return roleName === undefined ? detail : `${detail} · ${roleName}`;
}
