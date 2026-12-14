import { useMemo, useState } from "react";
import {
  BookMarkedIcon,
  ExternalLinkIcon,
  LoaderCircleIcon,
} from "lucide-react";

import { formatReferenceCitation } from "@/hooks/use-reference-preview";
import {
  bibleWordBookDefinitions,
  bibleWordBookItemValue,
  bibleWordBookLinkTarget,
  bibleWordBookVerseFilter,
  orderBibleWordBookResults,
  type BibleWordBookResult,
} from "@/lib/bible-word-book";
import { bibleWordBookScanUrl, bibleWordBookSources } from "@/lib/bible-word-book-sources";
import { BIBLE_BOOKS } from "@/lib/bible-books";
import { parseBibleReference } from "@/lib/references";
import { cn } from "@/lib/utils";
import type { BibleWordBookLink } from "@/types/reader";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StudySearchForm } from "@/components/reader/study-search-form";
import { ToolReferenceList } from "@/components/reader/tool-reference-list";
import type { ToolReferenceActions } from "@/components/reader/tool-reference-context";

const PAGE_SIZE = 50;

const scanLinkClass = "inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

function referenceLabel(code: string) {
  const location = parseBibleReference(code);
  if (!location) return code;
  return formatReferenceCitation(
    BIBLE_BOOKS[location.bookIndex].name,
    location.startChapterIndex,
    location.startVerse,
    location.endChapterIndex,
    location.endVerse,
  );
}

type BibleWordBookToolProps = ToolReferenceActions & {
  hasInfo: boolean;
  isOpen: boolean;
  isLoading: boolean;
  isSearching: boolean;
  error: string | null;
  searchTerm: string;
  results: BibleWordBookResult[];
  wordAccordionValue: string[];
  onWordAccordionValueChange: (value: string[]) => void;
  onSearch: (term: string) => void;
  onOpenEntry: (link: BibleWordBookLink) => void;
};

export function BibleWordBookTool({
  hasInfo,
  isOpen,
  isLoading,
  isSearching,
  error,
  searchTerm,
  results,
  wordAccordionValue,
  onWordAccordionValueChange,
  onSearch,
  onOpenEntry,
  renderPreview,
  onOpenReference,
  onCloseSidebar,
}: BibleWordBookToolProps) {
  const ordered = useMemo(
    () => orderBibleWordBookResults(results, searchTerm),
    [results, searchTerm],
  );
  const [page, setPage] = useState({ term: "", count: PAGE_SIZE });
  const visibleCount = page.term === searchTerm ? page.count : PAGE_SIZE;
  const matchesVerse = bibleWordBookVerseFilter(searchTerm);

  return (
    <AccordionItem value="bible-word-book">
      <AccordionTrigger
        className={cn(hasInfo && "text-success")}
      >
        <BookMarkedIcon />
        Bible Word-Book
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-2 overflow-visible">
        {isOpen ? (
          <>
            <StudySearchForm
              name="bible-word-book-search"
              placeholder="Search a word or verse, e.g. Jude 1:20"
              ariaLabel="Search Bible Word-Book"
              loading={isLoading || isSearching}
              value={searchTerm}
              allowReset
              onSearch={onSearch}
            />
            {isLoading || isSearching ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircleIcon className="size-4 animate-spin" />
                {isLoading ? "Loading Bible Word-Book..." : "Searching Bible Word-Book..."}
              </p>
            ) : error ? (
              <p className="text-sm text-destructive">{error}</p>
            ) : results.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {searchTerm.trim()
                  ? "No matching entry found."
                  : "Click a word in the text or search the Bible Word-Book."}
              </p>
            ) : (
              <Accordion
                className="w-full rounded-md border px-2 **:data-[slot=accordion-trigger]:transition-none [&_[data-slot=accordion-content]]:pb-1 [&_[data-slot=accordion-trigger]]:py-1 [&_[data-slot=accordion-trigger]>svg]:transition-none"
                multiple
                value={wordAccordionValue}
                onValueChange={(value) =>
                  onWordAccordionValueChange(value.filter(Boolean) as string[])
                }
              >
                {ordered.slice(0, visibleCount).flatMap(({ key, entry }) => {
                  const definitions = bibleWordBookDefinitions(entry);
                  return definitions.map((definition, index) => {
                    if (matchesVerse && !matchesVerse(definition)) return null;
                    const value = bibleWordBookItemValue(key, index + 1);
                    const sources = bibleWordBookSources(definition);
                    return (
                      <AccordionItem key={value} value={value}>
                        <AccordionTrigger>
                          <span className="truncate">{key}</span>
                          {definitions.length > 1 ? (
                            <span className="mr-auto text-xs font-normal text-muted-foreground">
                              {index + 1} of {definitions.length}
                              {definition.partOfSpeechLabel && ` · ${definition.partOfSpeechLabel}`}
                            </span>
                          ) : null}
                        </AccordionTrigger>
                        <AccordionContent className="flex flex-col gap-2 text-sm leading-relaxed wrap-anywhere">
                          <div className="flex flex-wrap items-center gap-2">
                            {sources[0]?.year === 1866 ? (
                              <Badge variant="secondary">1866 first edition</Badge>
                            ) : null}
                            {definitions.length === 1 && definition.partOfSpeechLabel ? (
                              <Badge variant="outline">{definition.partOfSpeechLabel}</Badge>
                            ) : null}
                            {definition.partOfSpeech ? (
                              <Badge variant="outline">{definition.partOfSpeech}</Badge>
                            ) : null}
                            {entry.aliases?.length ? (
                              <Badge variant="outline">
                                {entry.aliases.length} alias
                                {entry.aliases.length === 1 ? "" : "es"}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="whitespace-pre-line text-muted-foreground">{definition.meaning}</p>
                          {entry.aliases?.length ? (
                            <p className="text-xs text-muted-foreground">
                              Also: {entry.aliases.join(", ")}
                            </p>
                          ) : null}
                          {definition.relatedEntries?.length ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs text-muted-foreground">Related</span>
                              {definition.relatedEntries.map((target) => (
                                <Button
                                  key={bibleWordBookLinkTarget(target).key}
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() => onOpenEntry(target)}
                                >
                                  {bibleWordBookLinkTarget(target).key}
                                </Button>
                              ))}
                            </div>
                          ) : null}
                          {definition.citationNote ? (
                            <p className="text-xs text-muted-foreground">{definition.citationNote}</p>
                          ) : null}
                          {definition.sourceReferences?.length ? (
                            <ToolReferenceList
                              references={definition.sourceReferences}
                              referenceLabels={Object.fromEntries(
                                definition.sourceReferences.map((code) => [code, referenceLabel(code)]),
                              )}
                              highlightWord={key}
                              renderPreview={renderPreview}
                              onOpenReference={onOpenReference}
                              onCloseSidebar={onCloseSidebar}
                            />
                          ) : null}
                          {definition.body ? (
                            <details className="rounded-md border px-2">
                              <summary className="cursor-pointer py-2 text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">
                                Further notes and literary references
                              </summary>
                              <div className="pb-2">
                                <p className="whitespace-pre-line text-sm leading-relaxed">
                                  {definition.body}
                                </p>
                              </div>
                            </details>
                          ) : null}
                          {sources.length ? (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="text-xs text-muted-foreground">Scans</span>
                              {sources.map(({ year, page, url }) => (
                                <a key={url} href={url} target="_blank" rel="noreferrer" className={scanLinkClass}>
                                  <ExternalLinkIcon className="size-3.5" />
                                  {year} · p. {page}
                                </a>
                              ))}
                            </div>
                          ) : null}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  });
                })}
              </Accordion>
            )}
            {!isLoading && !isSearching && !error && ordered.length > visibleCount ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setPage({ term: searchTerm, count: visibleCount + PAGE_SIZE })}
              >
                Show more ({ordered.length - visibleCount} remaining)
              </Button>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <a href={bibleWordBookScanUrl(1884)} target="_blank" rel="noreferrer" className={scanLinkClass}>
                <ExternalLinkIcon className="size-3.5" />
                1884 second edition
              </a>
              <a href={bibleWordBookScanUrl(1866)} target="_blank" rel="noreferrer" className={scanLinkClass}>
                <ExternalLinkIcon className="size-3.5" />
                1866 first edition
              </a>
            </div>
          </>
        ) : null}
      </AccordionContent>
    </AccordionItem>
  );
}
