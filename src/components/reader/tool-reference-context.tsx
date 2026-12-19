import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Book } from "@/types/bible";
import type { ToolReferenceDisplayMode } from "@/types/reader";

export type ReferencePreviewRenderer = (
  reference: string,
  highlightWord: string,
  options?: { includeContext?: boolean; citationActions?: ReactNode; contextId?: string },
) => ReactNode;
export type ToolReferenceActions = {
  renderPreview: ReferencePreviewRenderer;
  onOpenReference: (reference: string) => void;
  onCloseSidebar: () => void;
};
const ToolReferenceContext = createContext<{
  mode: ToolReferenceDisplayMode;
  books: Book[];
  quizActions: ToolReferenceActions | null;
}>({ mode: "buttons", books: [], quizActions: null });

export function ToolReferenceDisplayModeProvider({ mode, books, quizActions, children }: {
  mode: ToolReferenceDisplayMode;
  books: Book[];
  quizActions: ToolReferenceActions;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ mode, books, quizActions }), [mode, books, quizActions]);
  return <ToolReferenceContext.Provider value={value}>{children}</ToolReferenceContext.Provider>;
}

// The shared context also supplies Quiz with the reader's navigation and passage renderer.
export function useToolReferenceContext() { return useContext(ToolReferenceContext); }
