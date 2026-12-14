import { BIBLE_BOOKS } from "@/lib/bible-books";
import { parseBibleReference } from "@/lib/references";
import type { BibleWordBookDefinition, BibleWordBookEntry, BibleWordBookLink } from "@/types/reader";

export type BibleWordBookResult = { key: string; entry: BibleWordBookEntry };

export function bibleWordBookDefinitions(entry: BibleWordBookEntry) {
  return "definitions" in entry ? entry.definitions : [entry];
}

export function bibleWordBookItemValue(key: string, definition = 1) {
  return definition === 1 ? key : `${key}#${definition}`;
}

export function bibleWordBookLinkTarget(link: BibleWordBookLink) {
  return typeof link === "string" ? { key: link, definition: 1 } : link;
}

export function bibleWordBookSearchStrings(
  key: string,
  entry: BibleWordBookEntry,
  term = "",
) {
  const matchesVerse = bibleWordBookVerseFilter(term);
  if (matchesVerse) {
    return bibleWordBookDefinitions(entry).some(matchesVerse) ? [term] : [];
  }

  return [
    key,
    ...(entry.aliases ?? []),
    ...bibleWordBookDefinitions(entry).flatMap((definition) => [
      definition.partOfSpeech ?? "",
      definition.partOfSpeechLabel ?? "",
      definition.meaning,
      definition.body,
      ...(definition.sourceReferences ?? []),
    ]),
  ];
}

// Match the displayed verse exactly, including a verse inside a printed range.
// A substring search for John 3:1 would also find 1 John 3:1 and John 3:16.
export function bibleWordBookVerseFilter(term: string) {
  const match = term.includes(":") && /^(.+?)\s+(\d+):(\d+)(?:[-–](\d+))?$/.exec(term.trim());
  if (!match) return null;
  const name = match[1].toLowerCase();
  const book = name === "psalm" ? "psalms" : name;
  const chapterIndex = Number(match[2]) - 1;
  const start = Number(match[3]);
  const end = Number(match[4] ?? match[3]);
  return (definition: BibleWordBookDefinition) =>
    start <= end && (definition.sourceReferences ?? []).some((code) => {
      const ref = parseBibleReference(code);
      return ref && BIBLE_BOOKS[ref.bookIndex].name.toLowerCase() === book &&
        ref.startChapterIndex === chapterIndex && ref.endChapterIndex === chapterIndex &&
        ref.startVerse <= start && ref.endVerse >= end;
    });
}

export function orderBibleWordBookResults(results: BibleWordBookResult[], term: string) {
  const query = term.trim().toLowerCase();
  if (!query || results.length < 2) return results;
  const rank = ({ key, entry }: BibleWordBookResult) => {
    const heading = key.toLowerCase();
    if (heading === query) return 0;
    if (entry.aliases?.some((alias) => alias.toLowerCase() === query)) return 1;
    if (heading.startsWith(query)) return 2;
    if (heading.includes(query)) return 3;
    return 4;
  };
  return [...results].sort((a, b) => rank(a) - rank(b));
}
