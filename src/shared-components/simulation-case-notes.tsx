import { Check, type Icon, Prohibit } from "@phosphor-icons/react";
import type { CandidateSimulationExercise } from "@/lib/types/simulations";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationCaseNotesProps = {
  exercise: CandidateSimulationExercise;
};

type CaseNotesBlockProps = {
  heading: string;
  text: string;
};

type OfferListProps = {
  heading: string;
  offers: readonly string[];
  icon: Icon;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One headed paragraph of the notes; nothing when the author left it empty. */
function CaseNotesBlock({ heading, text }: CaseNotesBlockProps) {
  if (text.trim() === "") return null;

  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold">{heading}</h3>
      <p className="text-sm whitespace-pre-line text-pretty">{text}</p>
    </div>
  );
}

/** What the candidate can or can't offer, one line each; nothing when the list is empty. */
function OfferList({ heading, offers, icon: OfferIcon }: OfferListProps) {
  const written = offers.filter((offer) => offer.trim() !== "");
  if (written.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold">{heading}</h3>
      <ul className="flex flex-col gap-1">
        {written.map((offer, index) => (
          <li key={index} className="flex items-start gap-2 text-sm">
            <OfferIcon
              aria-hidden
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
            />
            {offer}
          </li>
        ))}
      </ul>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Takes only the candidate projection, so nothing the caller holds back can
// reach these notes by accident.
/** The case notes a simulation candidate reads before the call and keeps open during it. */
export function SimulationCaseNotes({ exercise }: SimulationCaseNotesProps) {
  const { candidateBrief } = exercise;

  return (
    <div className="flex flex-col gap-5">
      <CaseNotesBlock heading="Who you are" text={candidateBrief.role} />
      <CaseNotesBlock
        heading="What the ticket shows"
        text={candidateBrief.situation}
      />
      {candidateBrief.policies.trim() === "" ? null : (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold">Policies</h3>
          <MarkdownContent content={candidateBrief.policies} />
        </div>
      )}
      <OfferList
        heading="You can offer"
        offers={candidateBrief.canOffer}
        icon={Check}
      />
      <OfferList
        heading="You can't offer"
        offers={candidateBrief.cannotOffer}
        icon={Prohibit}
      />
    </div>
  );
}
