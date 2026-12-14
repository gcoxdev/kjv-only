import type { BibleWordBookDefinition } from "@/types/reader";

const scans = {
  1884: "biblewordbookglo00wrigiala",
  1866: "biblewordbookag01wriggoog",
};

export function bibleWordBookScanUrl(year: keyof typeof scans, page?: number) {
  const id = scans[year];
  const book = `https://archive.org/details/${id}`;
  if (!page) return `${book}/mode/2up`;

  // The archive omits page labels at the ends of the books. Use the
  // corresponding physical PDF page for those leaves, including the addenda.
  if (page < 3 || (year === 1884 && page > 677)) {
    const offset = year === 1884 ? 16 : 19;
    return `https://archive.org/download/${id}/${id}.pdf#page=${page + offset}`;
  }
  return `${book}/page/${page}/mode/1up`;
}

export function bibleWordBookSources({ sourcePage, firstEditionPages }: BibleWordBookDefinition) {
  const sources = [];
  if (sourcePage) {
    sources.push({ year: 1884, page: sourcePage, url: bibleWordBookScanUrl(1884, sourcePage) });
  }
  for (const page of firstEditionPages ?? []) {
    sources.push({ year: 1866, page, url: bibleWordBookScanUrl(1866, page) });
  }
  return sources;
}
