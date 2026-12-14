import { useCallback } from "react";

import { useDictionarySearchTool } from "@/hooks/use-dictionary-search-tool";
import {
  bibleWordBookItemValue,
  bibleWordBookLinkTarget,
  bibleWordBookSearchStrings,
  type BibleWordBookResult,
} from "@/lib/bible-word-book";
import { loadBibleWordBook } from "@/lib/reader-data";
import type {
  BibleWordBookEntry,
  BibleWordBookLink,
  BibleWordBookPayload,
} from "@/types/reader";

const mapResult = (key: string, entry: BibleWordBookEntry) => ({ key, entry });

export function useBibleWordBookSearch(setExpanded: (items: string[]) => void) {
  const search = useDictionarySearchTool<
    BibleWordBookPayload,
    BibleWordBookEntry,
    BibleWordBookResult
  >({
    load: loadBibleWordBook,
    errorMessage: "Failed to load Bible Word-Book data",
    mapResult,
    getSearchStrings: bibleWordBookSearchStrings,
  });
  const { applySearch, payload, setSearchTerm, setSelectedResult } = search;

  const onSearch = useCallback(
    (term?: string) => {
      setExpanded([]);
      applySearch(term);
    },
    [applySearch, setExpanded],
  );

  const openEntry = useCallback(
    (link: BibleWordBookLink) => {
      const { key, definition } = bibleWordBookLinkTarget(link);
      if (!payload?.[key]) return;
      setSearchTerm("");
      setSelectedResult(mapResult(key, payload[key]));
      setExpanded([bibleWordBookItemValue(key, definition)]);
    },
    [payload, setExpanded, setSearchTerm, setSelectedResult],
  );

  return { ...search, openEntry, onSearch };
}
