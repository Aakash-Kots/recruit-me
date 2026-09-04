import { describe, expect, test } from "vitest";
import { locateQuoteInBlock } from "@/lib/helpers/resume-revision/locate-quote-in-block";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("locateQuoteInBlock", () => {
  test("an exact quote returns the range it occupies", () => {
    const range = locateQuoteInBlock({
      blockText: "Led the platform team and cut latency 40%.",
      quote: "cut latency 40%",
    });
    expect(range).toEqual({ start: 26, end: 41 });
  });

  // A PDF text layer wraps mid-sentence, so a model that reflowed the quote onto
  // one line is quoting faithfully and must still be located.
  test("a quote whose line wrap collapsed still matches", () => {
    const blockText = "Led the platform\nteam and cut latency.";
    const range = locateQuoteInBlock({
      blockText,
      quote: "platform team",
    });
    expect(range).not.toBeNull();
    expect(blockText.slice(range?.start, range?.end)).toBe("platform\nteam");
  });

  test("a curly apostrophe matches its straight form", () => {
    const blockText = "Owned the team’s roadmap.";
    const range = locateQuoteInBlock({ blockText, quote: "the team's roadmap" });
    expect(blockText.slice(range?.start, range?.end)).toBe("the team’s roadmap");
  });

  test("an en dash matches a hyphen", () => {
    const blockText = "Shipped 2021–2022 without an outage.";
    const range = locateQuoteInBlock({ blockText, quote: "2021-2022" });
    expect(blockText.slice(range?.start, range?.end)).toBe("2021–2022");
  });

  test("a paraphrased middle still matches on its head and tail", () => {
    const blockText =
      "Rebuilt the ingestion pipeline end to end and cut p99 latency by 40%.";
    const range = locateQuoteInBlock({
      blockText,
      quote: "Rebuilt the ingestion pipeline from scratch and cut p99 latency by 40%.",
    });
    expect(range).not.toBeNull();
    expect(blockText.slice(range?.start, range?.end)).toContain("Rebuilt the");
  });

  // A span far longer than the quote is a coincidence, not a match, and would
  // highlight text the comment never mentioned.
  test("a head-and-tail hit spanning far too much text is rejected", () => {
    const range = locateQuoteInBlock({
      blockText:
        "Owned the release process end to end, across three teams and two " +
        "years, then rewrote the deployment tooling from start to finish.",
      quote: "Owned the release process from start to finish",
    });
    expect(range).toBeNull();
  });

  test("an empty quote never matches", () => {
    expect(
      locateQuoteInBlock({ blockText: "Anything at all", quote: "   " }),
    ).toBeNull();
  });

  test("a quote that is simply absent returns null", () => {
    expect(
      locateQuoteInBlock({ blockText: "Built things", quote: "Kubernetes" }),
    ).toBeNull();
  });
});
