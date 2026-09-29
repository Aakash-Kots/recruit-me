// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Deliberately bare: this route only redirects, to a workspace or to creating
// one, so any frame drawn here would flash the wrong page before the real one.
/** A blank full-screen placeholder held while the viewer's workspace is picked and they are redirected. */
export default function OrgEntryLoading() {
  return (
    <main aria-busy="true" className="bg-background min-h-screen">
      <span className="sr-only">Loading</span>
    </main>
  );
}
