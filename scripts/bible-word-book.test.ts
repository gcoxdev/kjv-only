import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  bibleWordBookDefinitions,
  bibleWordBookLinkTarget,
  bibleWordBookSearchStrings,
  bibleWordBookVerseFilter,
  orderBibleWordBookResults,
} from "../src/lib/bible-word-book";
import { bibleWordBookScanUrl, bibleWordBookSources } from "../src/lib/bible-word-book-sources";
import { parseBibleReference, resolveBibleWordBookKey } from "../src/lib/references";
import type { BibleWordBookPayload } from "../src/types/reader";

const entries: BibleWordBookPayload = JSON.parse(
  readFileSync("public/references/bible-word-book.json", "utf8"),
);

const definitions = (key: string) => bibleWordBookDefinitions(entries[key]);
const first = (key: string) => definitions(key)[0];

describe("published Bible Word-Book", () => {
  it("keeps the 1884 text first and attaches comparisons to the right sense", () => {
    expect(bibleWordBookSources(first("Handbreadth"))).toEqual([
      { year: 1884, page: 304, url: "https://archive.org/details/biblewordbookglo00wrigiala/page/304/mode/1up" },
      { year: 1866, page: 242, url: "https://archive.org/details/biblewordbookag01wriggoog/page/242/mode/1up" },
    ]);
    expect(definitions("Journey").map((d) => d.firstEditionPages)).toEqual([[280], undefined]);
    expect(definitions("Attire").map((d) => d.firstEditionPages)).toEqual([[45, 550], [45, 551]]);
    expect(first("Wicked").firstEditionPages).toEqual([562]);
    expect(bibleWordBookScanUrl(1866, 1)).toMatch(/goog\.pdf#page=20$/);
    expect(bibleWordBookScanUrl(1884, 1)).toMatch(/iala\.pdf#page=17$/);
    expect(bibleWordBookScanUrl(1884, 678)).toMatch(/iala\.pdf#page=694$/);
    expect(bibleWordBookScanUrl(1884, 680)).toMatch(/iala\.pdf#page=696$/);
  });

  it("provides printed sources for every definition and distinguishes the first edition", () => {
    const missing: string[] = [];
    const firstOnly: string[] = [];
    for (const [key, entry] of Object.entries(entries)) {
      for (const d of bibleWordBookDefinitions(entry)) {
        const scans = bibleWordBookSources(d);
        if (!scans.length) missing.push(key);
        if (scans[0]?.year === 1866) firstOnly.push(key);
        const pages = d.firstEditionPages ?? [];
        if (pages.some((page, i) => !Number.isInteger(page) || page > 562 || page <= (pages[i - 1] ?? 0))) {
          missing.push(key);
        }
        if (d.sourcePage !== undefined && (!Number.isInteger(d.sourcePage) || d.sourcePage < 1 || d.sourcePage > 680)) {
          missing.push(key);
        }
      }
    }
    expect(missing).toEqual([]);
    expect(firstOnly.sort()).toEqual(["Ail", "Answer", "Cubit", "Outer", "Outgo"]);
    expect(first("Handbreadth").relatedEntries).toContain("Cubit");
    expect(first("Cubit").relatedEntries).toContain("Handbreadth");
    expect(first("Cubit").firstEditionPages).toEqual([137, 138]);
    expect(first("Cubit").meaning).toContain("tip of the middle finger");
    expect(first("Answer").sourceReferences).toHaveLength(18);
    expect(first("Answer").sourceReferences).toContain("2TI.4.16");
    expect(first("Ail").body).toContain("2 Esd. ix. 42");
    expect(first("Ail").sourceReferences).toBeUndefined();
    expect(first("Outer").relatedEntries).toContainEqual({ key: "Utter", definition: 2 });
    expect(first("Outgo").sourceReferences).toEqual(["MRK.6.32"]);
    expect(first("Outwent").sourceReferences).toEqual(["MRK.6.33"]);
    expect(first("Outwent").relatedEntries).toContain("Outgo");
  });

  it("finds older headings and restores Sware from the revised edition", () => {
    expect(resolveBibleWordBookKey(entries, "cubits")).toBe("Cubit");
    expect(resolveBibleWordBookKey(entries, "Coney")).toBe("Cony");
    expect(resolveBibleWordBookKey(entries, "Crudle")).toBe("Cruddle");
    expect(resolveBibleWordBookKey(entries, "Play the man")).toBe("Play the men");
    expect(resolveBibleWordBookKey(entries, "Curious arts")).toBe("Curious, curiously");
    expect(resolveBibleWordBookKey(entries, "Swarest")).toBe("Sware");
    expect(first("Sware").sourcePage).toBe(583);
    expect(first("Sware").firstEditionPages).toEqual([470]);
    expect(first("Sware").sourceReferences).toEqual(["NUM.11.12"]);
    expect(first("Swaddling-clothes").sourceReferences).not.toContain("NUM.11.12");
    expect(first("Swaddling-clothes").body).not.toContain("Sware");
  });

  it("keeps headings separate from adjacent entries and the publisher's index", () => {
    expect(resolveBibleWordBookKey(entries, "an")).toBe("A");
    expect(first("Abashed").meaning).toContain("Ecclus. iv. 25");
    expect(first("Acquaintance").body).not.toContain("Adamant,");
    expect(first("Acquaintance").sourceReferences).toEqual(["PSA.31.11"]);
    expect(first("Adamant").sourceReferences).toEqual(["EZK.3.9", "ZEC.7.12"]);
    expect(first("Adder").meaning).toBeTruthy();
    expect(first("Yourselves").body).not.toMatch(/index of editions/i);
    expect(first("Yourselves").sourceReferences).toEqual(["1TH.3.3", "1TH.5.2"]);
    expect(first("Handmaid").meaning).toContain("A female servant.");
    expect(first("Adamant").sourcePage).toBe(11);
  });

  it("resolves every heading and cross-reference to a distinct existing entry", () => {
    const errors: string[] = [];
    for (const [key, entry] of Object.entries(entries)) {
      if (resolveBibleWordBookKey(entries, key) !== key) {
        errors.push(key);
      }
      for (const alias of entry.aliases ?? []) {
        if (resolveBibleWordBookKey(entries, alias.toLowerCase()) !== key) {
          errors.push(`${key} has a conflicting alias: ${alias}`);
        }
      }
      for (const link of bibleWordBookDefinitions(entry).flatMap((d) => d.relatedEntries ?? [])) {
        const { key: target, definition } = bibleWordBookLinkTarget(link);
        if (key === target || !Object.hasOwn(entries, target) || !definitions(target)[definition - 1]) {
          errors.push(`${key} → ${target} #${definition}`);
        }
      }
    }
    expect(errors).toEqual([]);
    expect(first("Endirons").relatedEntries).toContain("Andirons");
    expect(first("Flix").relatedEntries).toContain("Flux");
    expect(first("Broided").relatedEntries).toContain("Broidered");
    expect(first("Shoelatchet").relatedEntries).toContain("Latchet");
    expect(first("Latchet").relatedEntries).toContain("Shoelatchet");
    expect(definitions("Grin").map((d) => d.relatedEntries)).toEqual([undefined, ["Gin"]]);
    expect(first("Confusion").relatedEntries).toEqual(["Confound"]);
    expect(first("Its").relatedEntries).toEqual(["It"]);
    expect(first("Iterate").relatedEntries).toBeUndefined();
    expect(first("Cocker").relatedEntries).toEqual([{ key: "Set", definition: 2 }]);
    expect(definitions("Set")[1].body).toContain("cocker");
    expect(first("Instant").relatedEntries).toEqual([{ key: "Hand", definition: 2 }]);
    expect(definitions("Hand")[1].body).toContain("Plutarch, p. 691");
  });

  it("keeps similar spellings from sending readers to unrelated definitions", () => {
    expect(resolveBibleWordBookKey(entries, "wares")).toBe("Ware");
    expect(resolveBibleWordBookKey(entries, "warred")).toBe("War");
    expect(resolveBibleWordBookKey(entries, "whited")).toBe("White");
    expect(resolveBibleWordBookKey(entries, "scent")).toBe("Sent");
    expect(resolveBibleWordBookKey(entries, "winneth")).toBe("Win");
    expect(resolveBibleWordBookKey(entries, "eared")).toBe("Ear");
    for (const [word, wrong] of [
      ["earth", "Ear"], ["hearth", "Hear"], ["cometh", "Corn"], ["Jared", "Jar"],
      ["Mars", "Mar"], ["toes", "To"], ["wines", "Win"], ["sentest", "Sent"],
    ]) {
      expect(resolveBibleWordBookKey(entries, word)).not.toBe(wrong);
    }
  });

  it("follows repeated books, abbreviated titles and verse lists in the print", () => {
    const expected = {
      "All to": ["LUK.8.5"],
      Appoint: ["JOS.20.8"],
      "At one": ["LUK.1.79"],
      Avouch: ["MRK.13.28"],
      Botch: ["LUK.16.20"],
      But: ["JHN.3.3", "JHN.12.24"],
      Careful: ["EZR.7.20"],
      Cieled: ["2CH.3.7", "2CH.3.8", "2CH.3.9"],
      "Curious, curiously": ["EXO.35.33"],
      Dear: ["PSA.72.14"],
      Distaff: ["NEH.3.12", "NEH.3.14", "NEH.3.15"],
      Fray: ["MRK.10.23"],
      Habergeon: ["EPH.6.14", "REV.9.9"],
      "House, to": ["JDG.19.15"],
      In: ["LUK.21.5"],
      It: ["LUK.20.26", "LUK.21.11", "LUK.24.27"],
      Maliciousness: ["LUK.10.3"],
      Munition: ["JDG.6.2"],
      Reproof: ["JOB.13.6"],
      "Turn again": ["JOB.16.22"],
      Worship: ["MAT.13.57", "MAT.19.19"],
    };
    for (const [key, refs] of Object.entries(expected)) {
      expect(first(key).sourceReferences, key).toEqual(expect.arrayContaining(refs));
    }
    expect(first("Careful").meaning).toContain("whatsoever more shall be needful");
    expect(first("Succourer").meaning).toBe("(Rom. xvi. 2). A helper.");
    expect(first("Botch").body).toContain("Luke xvi. 20");
  });

  it("preserves the printed notation and links KJV verses, lists and ranges", () => {
    expect(first("Abate").meaning).toContain("Lev. xxvii. 18");
    expect(first("Abate").sourceReferences).toEqual(["LEV.27.18", "DEU.34.7"]);
    expect(first("Evidence").sourceReferences).toEqual([
      "JER.32.10", "JER.32.11", "JER.32.12", "JER.32.14",
    ]);
    expect(first("Botch").sourceReferences).toContain("EXO.9.9-11");
    expect(first("Gainsay").sourceReferences).toContain("JUD.1.11");
    expect(first("Confidences").sourceReferences).toEqual(["JER.2.37"]);
    expect(first("Set to").sourceReferences).toEqual(["JHN.3.33"]);
    expect(first("Truth, of a").sourceReferences).toContain("MAT.14.33");
    expect(first("Felloes").sourceReferences).toEqual(["1KI.7.33"]);
    expect(first("But").sourceReferences).toContain("AMO.3.7");
    expect(first("Drave").sourceReferences).toContain("EXO.14.25");
    expect(first("Entreat").sourceReferences).toContain("MAT.22.6");
  });

  it("links printed verses even when the reader might question their relevance", () => {
    expect(first("Long time").sourceReferences).toEqual(["ACT.14.18"]);
    expect(first("One").sourceReferences).toContain("1KI.16.2");
    expect(first("Heavily").sourceReferences).toEqual(["PSA.42.11", "PSA.43.2"]);
    expect(first("But").body).toContain("Amos iii. 17");
    expect(first("But").citationNote).toContain("Amos 3:7");
    expect(first("Upon").sourceReferences).not.toContain("GEN.31.1");
    expect(first("Abashed").sourceReferences).toBeUndefined();
    expect(first("Amazed").sourceReferences).toEqual(["JDG.20.41", "MRK.14.33"]);
  });

  it("recovers damaged book names and references in the notes", () => {
    const edify = first("Edify");
    expect(edify.body).toContain("Jude 20");
    expect(edify.sourceReferences).toEqual([
      "ACT.9.31", "1CO.8.1", "1CO.14.4", "1CO.14.7", "ACT.20.32", "COL.2.7", "JUD.1.20",
    ]);
    expect(first("Passions").sourceReferences).toContain("JAS.5.17");
    expect(definitions("Much")[1].sourceReferences).toContain("LUK.1.63");
    expect(first("Let").sourceReferences).toBeUndefined();
    expect(definitions("Let")[1].sourceReferences).toContain("ROM.1.13");
    expect(first("Lewd").sourceReferences).toContain("ACT.17.3");
    expect(first("Hireling").sourceReferences).toContain("JOB.7.2");
    expect(first("Make mention").sourceReferences).toContain("JER.4.16");
    expect(first("Wholesome").sourceReferences).toContain("PRO.16.24");
  });

  it("keeps printed headings, literary notes and verse links together", () => {
    expect(first("Of").sourceReferences).toContain("RUT.2.16");
    expect(entries.Off).toBeUndefined();
    expect(first("Knap").sourceReferences).toEqual(["PSA.46.9"]);
    expect(first("Knit").sourceReferences).toEqual(["JDG.20.11", "1SA.18.1", "PSA.85.11"]);
    expect(first("Muted").sourceReferences).toBeUndefined();
    expect(first("My").sourceReferences).toEqual(["PSA.109.3"]);
    expect(first("Touching").sourceReferences).toEqual(["NUM.8.26", "GEN.27.42", "MAT.18.19"]);
    expect(first("Touch-stone").body).toContain("O Buckingham");
    expect(first("To-ward").relatedEntries).toEqual(["Ward"]);
    expect(first("To you wards").sourceReferences).toEqual(["2CO.1.12"]);
    expect(definitions("Ready").map((d) => d.sourceReferences?.length)).toEqual([2, 4]);
    expect(definitions("Well")[2].sourceReferences).toEqual(["PSA.128.2"]);
    expect(resolveBibleWordBookKey(entries, "Sodden")).toBe("Sod");
    expect(resolveBibleWordBookKey(entries, "Much (adverb)")).toBe("Much");
    expect(resolveBibleWordBookKey(entries, "What time")).toBe("What");
    expect(JSON.stringify(entries)).not.toMatch(/WORD-BOO[If]C/i);
  });

  it("puts exact words and aliases ahead of matches in quotations", () => {
    const results = ["At light", "Garnish", "Lightness", "Light", "Journey"].map(
      (key) => ({ key, entry: entries[key] }),
    );
    expect(orderBibleWordBookResults(results, " LIGHT ").map((r) => r.key))
      .toEqual(["Light", "Lightness", "At light", "Garnish", "Journey"]);
    expect(orderBibleWordBookResults(results, "journeyed")[0].key).toBe("Journey");
  });

  it("finds displayed citations, including verses in ranges, without partial verse matches", () => {
    const matches = (key: string, term: string) =>
      bibleWordBookSearchStrings(key, entries[key], term).includes(term);
    expect(matches("Edify", "Jude 1:20")).toBe(true);
    expect(matches("Edify", "Jude 1:2")).toBe(false);
    expect(matches("Journey", "luke 15:13")).toBe(true);
    expect(matches("Botch", "Exodus 9:10")).toBe(true);
    expect(matches("Botch", "Exodus 9:9-11")).toBe(true);
    expect(matches("Botch", "Exodus 9:9-12")).toBe(false);
    expect(matches("My", "Psalm 109:3")).toBe(true);
    expect(matches("My", "Psalms 109:3")).toBe(true);
  });

  it("separates the two printed Journey entries, including their notes and references", () => {
    const journey = definitions("Journey");
    expect(journey.map((d) => d.partOfSpeech)).toEqual(["v.i.", "sb"]);
    const [verb, noun] = journey;
    expect(verb.meaning).toContain("To travel.");
    expect(verb.body).toContain("Shakespeare");
    expect(verb.body).not.toContain("Plutarch");
    expect(verb.sourceReferences).toEqual(["JOS.9.17"]);
    expect(noun.meaning).toContain("took their journey");
    expect(noun.body).toContain("Plutarch");
    expect(noun.body).not.toContain("Shakespeare");
    expect(noun.sourceReferences).toEqual(["DEU.1.42", "DEU.10.6", "JDG.4.9", "LUK.15.13"]);
    expect(journey.map(bibleWordBookVerseFilter("Luke 15:13")!)).toEqual([false, true]);
    expect(journey.map(bibleWordBookVerseFilter("Joshua 9:17")!)).toEqual([true, false]);
    expect(bibleWordBookVerseFilter("Journey")).toBeNull();
    expect(resolveBibleWordBookKey(entries, "journeyed")).toBe("Journey");
    const search = bibleWordBookSearchStrings("Journey", entries.Journey);
    expect(search).toEqual(expect.arrayContaining(["JOS.9.17", "DEU.1.42", verb.body, noun.body]));
    expect(definitions("Clean").map((d) => d.sourcePage)).toEqual([135, 136]);
    expect(definitions("Ware").map((d) => d.sourceReferences)).toContainEqual(["LUK.8.27"]);
  });

  it("checks every linked verse against the reader's KJV corpus", () => {
    const { books }: { books: { chapters: { verses: { verse: number }[] }[] }[] } =
      JSON.parse(readFileSync("public/data/kjv-compact-v1.json", "utf8"));
    const errors: string[] = [];
    for (const key of Object.keys(entries)) {
      const senses = definitions(key);
      if (!senses.length) errors.push(key + " has no definitions");
      for (const definition of senses) {
        if (!definition.meaning.trim()) errors.push(key + " is missing its meaning");
        const refs = definition.sourceReferences ?? [];
        if (new Set(refs).size !== refs.length) errors.push(key + " has duplicates");
        for (const ref of refs) {
          const location = parseBibleReference(ref);
          if (!location) {
            errors.push(key + " → " + ref);
            continue;
          }
          const { bookIndex, startChapterIndex, endChapterIndex, startVerse, endVerse } = location;
          const chapters = books[bookIndex]?.chapters;
          if (
            chapters?.[startChapterIndex]?.verses[startVerse - 1]?.verse !== startVerse ||
            chapters?.[endChapterIndex]?.verses[endVerse - 1]?.verse !== endVerse
          ) {
            errors.push(key + " → " + ref);
          }
        }
      }
    }
    expect(errors).toEqual([]);
  });
});
