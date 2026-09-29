import { fromMarkdown } from "mdast-util-from-markdown";
import { toString } from "mdast-util-to-string";
import {
  COMPANY_CHUNK_MAX_CHARACTERS,
  COMPANY_CHUNK_TARGET_CHARACTERS,
} from "@/lib/constants/company-context";
import type { MarkdownChunk } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HeadingFrame = {
  depth: number;
  text: string;
};

type MarkdownSection = {
  headingPath: string[];
  start: number;
  end: number;
  /** Where each top-level block after the first begins, so an oversized section splits between them. */
  blockStarts: number[];
};

type SectionRun = {
  headingPath: string[];
  start: number;
  end: number;
};

type ChunkSlice = {
  headingPath: string[];
  content: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toCommonPrefix(left: string[], right: string[]): string[] {
  const shared = left.findIndex((text, index) => right[index] !== text);
  return left.slice(
    0,
    shared === -1 ? Math.min(left.length, right.length) : shared,
  );
}

// Sections tile the source exactly: each runs from its heading to the next one,
// and whitespace ahead of the first heading joins that heading's section.
function readSections(markdown: string): MarkdownSection[] {
  const blocks = fromMarkdown(markdown).children.flatMap((node) => {
    const start = node.position?.start.offset;
    return start === undefined ? [] : [{ node, start }];
  });
  const openings = blocks.flatMap((block, index) =>
    block.node.type === "heading"
      ? [
          {
            index,
            start: block.start,
            depth: block.node.depth,
            text: toString(block.node).trim(),
          },
        ]
      : [],
  );
  const firstHeadingStart = openings[0]?.start ?? markdown.length;
  const hasPreamble = markdown.slice(0, firstHeadingStart).trim().length > 0;

  const headingSections = openings.reduce<{
    stack: HeadingFrame[];
    sections: MarkdownSection[];
  }>(
    (state, opening, position) => {
      const stack = [
        ...state.stack.filter((frame) => frame.depth < opening.depth),
        { depth: opening.depth, text: opening.text },
      ];
      const next = openings[position + 1];
      const section: MarkdownSection = {
        headingPath: stack.map((frame) => frame.text),
        start: position === 0 && !hasPreamble ? 0 : opening.start,
        end: next?.start ?? markdown.length,
        blockStarts: blocks
          .slice(opening.index + 1, next?.index ?? blocks.length)
          .map((block) => block.start),
      };
      return { stack, sections: [...state.sections, section] };
    },
    { stack: [], sections: [] },
  ).sections;

  if (!hasPreamble) return headingSections;

  const preamble: MarkdownSection = {
    headingPath: [],
    start: 0,
    end: firstHeadingStart,
    blockStarts: blocks
      .slice(1, openings[0]?.index ?? blocks.length)
      .map((block) => block.start),
  };
  return [preamble, ...headingSections];
}

// Merges neighbouring pieces while the total stays within the limit; a piece
// already over it stands alone.
function packPieces(pieces: string[], limit: number): string[] {
  return pieces.reduce<string[]>((packed, piece) => {
    const last = packed.at(-1);
    if (last !== undefined && last.length + piece.length <= limit) {
      return [...packed.slice(0, -1), last + piece];
    }
    return [...packed, piece];
  }, []);
}

// Steps back off a low surrogate so a cut never splits one character in two.
function cutHard(text: string): string[] {
  if (text.length <= COMPANY_CHUNK_MAX_CHARACTERS) return [text];
  const code = text.charCodeAt(COMPANY_CHUNK_MAX_CHARACTERS);
  const cut =
    code >= 0xdc00 && code <= 0xdfff
      ? COMPANY_CHUNK_MAX_CHARACTERS - 1
      : COMPANY_CHUNK_MAX_CHARACTERS;
  return [text.slice(0, cut), ...cutHard(text.slice(cut))];
}

function splitBlock(block: string): string[] {
  if (block.length <= COMPANY_CHUNK_MAX_CHARACTERS) return [block];
  const lines = block.split(/(?<=\n)/).flatMap(cutHard);
  return packPieces(lines, COMPANY_CHUNK_TARGET_CHARACTERS);
}

function splitSection(markdown: string, section: MarkdownSection): string[] {
  const bounds = [section.start, ...section.blockStarts, section.end];
  const blocks = bounds
    .slice(0, -1)
    .map((start, index) => markdown.slice(start, bounds[index + 1]));
  return packPieces(
    blocks.flatMap(splitBlock),
    COMPANY_CHUNK_TARGET_CHARACTERS,
  );
}

// A run takes the next section while the pair still shares a heading at the
// run's parent level, so siblings merge but a new top-level topic never does.
function canJoinRun(run: SectionRun, section: MarkdownSection): boolean {
  if (section.end - run.start > COMPANY_CHUNK_TARGET_CHARACTERS) return false;
  const shared = toCommonPrefix(run.headingPath, section.headingPath).length;
  return shared >= Math.max(1, run.headingPath.length - 1);
}

function packSections(
  markdown: string,
  sections: MarkdownSection[],
): ChunkSlice[] {
  const { slices, run } = sections.reduce<{
    slices: ChunkSlice[];
    run: SectionRun | null;
  }>(
    (state, section) => {
      if (state.run !== null && canJoinRun(state.run, section)) {
        const headingPath = toCommonPrefix(
          state.run.headingPath,
          section.headingPath,
        );
        return {
          slices: state.slices,
          run: { ...state.run, headingPath, end: section.end },
        };
      }

      const flushed =
        state.run === null
          ? state.slices
          : [
              ...state.slices,
              {
                headingPath: state.run.headingPath,
                content: markdown.slice(state.run.start, state.run.end),
              },
            ];

      if (section.end - section.start <= COMPANY_CHUNK_MAX_CHARACTERS) {
        return {
          slices: flushed,
          run: {
            headingPath: section.headingPath,
            start: section.start,
            end: section.end,
          },
        };
      }

      const pieces = splitSection(markdown, section).map((content) => ({
        headingPath: section.headingPath,
        content,
      }));
      return { slices: [...flushed, ...pieces], run: null };
    },
    { slices: [], run: null },
  );

  if (run === null) return slices;
  return [
    ...slices,
    {
      headingPath: run.headingPath,
      content: markdown.slice(run.start, run.end),
    },
  ];
}

/** Cut normalized markdown into heading-scoped, size-bounded chunks, losslessly. */
export function splitMarkdownIntoChunks(markdown: string): MarkdownChunk[] {
  if (markdown.trim().length === 0) return [];

  return packSections(markdown, readSections(markdown)).map(
    (slice, ordinal) => ({
      ordinal,
      headingPath: slice.headingPath,
      content: slice.content,
    }),
  );
}
