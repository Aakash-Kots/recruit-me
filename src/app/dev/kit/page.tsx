import type { Metadata } from "next";
import { KitPreview } from "@/app/dev/kit/components/kit-preview";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Component kit",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Dev-only preview of every shared kit component, for visual QA against the storyboard. */
export default function KitPage() {
  return <KitPreview />;
}
