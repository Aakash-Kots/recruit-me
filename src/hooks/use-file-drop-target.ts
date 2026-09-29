"use client";

import { useRef, useState } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseFileDropTargetInput = {
  /** Receives at most `maxFiles` files per drop. */
  onFilesDropped: (files: File[]) => void;
  maxFiles: number;
};

type FileDropTargetHandlers = {
  onDragEnter: (event: React.DragEvent<HTMLElement>) => void;
  onDragOver: (event: React.DragEvent<HTMLElement>) => void;
  onDragLeave: (event: React.DragEvent<HTMLElement>) => void;
  onDrop: (event: React.DragEvent<HTMLElement>) => void;
};

type FileDropTarget = {
  isDraggingOver: boolean;
  /** Spread onto the element that accepts the drop. */
  dropTargetHandlers: FileDropTargetHandlers;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Dragged text or links are left to the browser: only a drag carrying files lights the target up.
/** Makes an element accept dropped files, tracking whether files are held over it. */
export function useFileDropTarget({
  onFilesDropped,
  maxFiles,
}: UseFileDropTargetInput): FileDropTarget {
  // Counts enters minus leaves, since dragging over a child fires a leave on the parent.
  const dragDepthRef = useRef(0);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const carriesFiles = (event: React.DragEvent<HTMLElement>) =>
    event.dataTransfer.types.includes("Files");

  return {
    isDraggingOver,
    dropTargetHandlers: {
      onDragEnter: (event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        dragDepthRef.current += 1;
        setIsDraggingOver(true);
      },
      onDragOver: (event) => {
        if (carriesFiles(event)) event.preventDefault();
      },
      onDragLeave: (event) => {
        if (!carriesFiles(event)) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingOver(false);
      },
      onDrop: (event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        dragDepthRef.current = 0;
        setIsDraggingOver(false);
        const files = Array.from(event.dataTransfer.files).slice(0, maxFiles);
        if (files.length > 0) onFilesDropped(files);
      },
    },
  };
}
