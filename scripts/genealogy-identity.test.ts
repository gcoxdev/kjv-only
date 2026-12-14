import { PERSON_REFERENCE_REVIEWS } from "../src/lib/person-place-corrections.ts";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeGenealogyPayload, enrichGenealogyPayload, GENEALOGY_ENRICHMENT_VERSION } from "../src/lib/genealogy.ts";
import { canonicalGenealogyId, COPIED_GENEALOGY_IDS, GENEALOGY_ID_ALIASES } from "../src/lib/genealogy-identities.ts";
import { validateFamilyTree } from "./lib/genealogy-review.mjs";
import { chapterVerseKey, normalizeConcordanceWord } from "../src/lib/references.ts";
import { genealogyPersonContext } from "../src/lib/genealogy-result-context.ts";
import { findGenealogyMatches } from "../src/lib/word-study-selection.ts";
import type { GenealogyCompactPayload, GenealogyPayload, GenealogyPerson } from "../src/types/reader.ts";
import type { Book } from "../src/types/bible.ts";

const source: GenealogyPayload = [
  ...JSON.parse(readFileSync("data-sources/genealogy.json", "utf8")),
  ...JSON.parse(readFileSync("data-sources/genealogy-additions.json", "utf8")),
];
const reviewed: Record<string, Record<string, { verses: string[]; numOccurrences: number }>> =
  JSON.parse(readFileSync("data-sources/genealogy-name-reviews.json", "utf8"));
const compact: GenealogyCompactPayload = JSON.parse(readFileSync("public/references/genealogy.compact.min.json", "utf8"));
const shipped = decodeGenealogyPayload(compact);
const byId = new Map(shipped.map(person => [person.id, person]));
const references = (person: GenealogyPerson) => [...new Set((person.verses?.byName ?? []).flatMap(entry => entry.verses))];

describe("genealogy identity boundaries", () => {
  it("restores Kore's two verse-backed sons and preserves other family assignments", () => {
    const kore = shipped.find(person => person.id === "kore_1619")!;
    expect(kore.children).toEqual([
      { id: "meshelemiah_1621", name: "Meshelemiah", verse: "1CH.26.1" },
      { id: "shallum_1615", name: "Shallum", verse: "1CH.9.19" },
    ]);
    for (const [name, id, ref] of [
      ["Meshelemiah", "meshelemiah_1621", "1CH.26.1"],
      ["Shallum", "shallum_1615", "1CH.9.19"],
    ]) {
      const matches = findGenealogyMatches(shipped, name, ref);
      expect(matches.map(person => person.id)).toEqual([id]);
      expect(matches[0].father).toEqual({ id: "kore_1619", name: "Kore" });
    }
  });

  it("preserves source family links across copies except for explicitly reviewed changes", () => {
    const sourceIds = new Set(source.map(person => person.id));
    const edges = (people: GenealogyPayload) => {
      const result = new Set<string>();
      for (const p of people) {
        for (const type of ["father", "mother", "spouses", "siblings", "children"] as const) {
          const value = p[type];
          for (const r of Array.isArray(value) ? value : [value]) {
            // For the eleven broken source IDs the other copy supplies the real target.
            if (!r?.id || !sourceIds.has(r.id)) continue;
            const ref = "verse" in r ? r.verse : "";
            result.add([canonicalGenealogyId(p.id), type, canonicalGenealogyId(r.id), ref].filter(Boolean).join(" "));
          }
        }
      }
      return result;
    };
    const before = edges(source);
    const after = edges(shipped);
    expect([...before].filter(edge => !after.has(edge)).sort()).toEqual([
      "eliasaph_420 father reuel_357",
      "eliasaph_420 siblings hobab_428 NUM.10.29",
      "eliasaph_420 siblings zipporah_358 EXO.2.21",
      "gideon_554 children abimelech_561 2SA.11.21",
      "hobab_428 siblings eliasaph_420 NUM.1.14",
      "jehozadak_1318 children jeshuah_1764 1CH.24.11",
      "jeshuah_1764 father jehozadak_1318",
      "reuel_357 children eliasaph_420 NUM.1.14",
      "zipporah_358 siblings eliasaph_420 NUM.1.14",
    ]);
    expect([...after].filter(edge => !before.has(edge)).sort()).toEqual([
      "eliasaph_420 father deuel_num_1_14",
      "kore_1619 children meshelemiah_1621 1CH.26.1",
      "kore_1619 children shallum_1615 1CH.9.19",
      "meshelemiah_1621 father kore_1619",
      "reumah_145 spouses nahor_104 GEN.22.24",
      "sennacherib_951 father sargon_isa_20_1",
      "shallum_1615 father kore_1619",
    ]);
  });

  it("redirects historical IDs exactly once without duplicating people", () => {
    expect(COPIED_GENEALOGY_IDS.size).toBe(72);
    expect(GENEALOGY_ID_ALIASES.size).toBe(75);
    for (const [oldId, id] of GENEALOGY_ID_ALIASES) {
      expect(byId.has(oldId)).toBe(false);
      expect(byId.has(id)).toBe(true);
      expect(canonicalGenealogyId(oldId)).toBe(id);
      expect(canonicalGenealogyId(id)).toBe(id);
    }
    expect(canonicalGenealogyId("unknown_123")).toBe("unknown_123");
    expect(shipped).toHaveLength(3084);
    expect(shipped.some(p => p.names.includes("Gabriel"))).toBe(true);
    expect(byId.has("god_1")).toBe(true);
    expect(() => validateFamilyTree(shipped)).not.toThrow();
  });

  it("leaves only reviewed namesakes with identical names and nonempty verse sets", () => {
    const groups = new Map<string, string[]>();
    for (const person of shipped) {
      const refs = references(person);
      if (!refs.length) continue;
      const key = JSON.stringify([person.gender, person.names.toSorted(), refs.sort()]);
      groups.set(key, [...(groups.get(key) ?? []), person.id]);
    }
    // New matches warrant reading the passage. They are never automatic merges.
    expect([...groups.values()].filter(ids => ids.length > 1)).toEqual([
      ["azariah_1939", "azariah_1942"], // 2 Chronicles 21:2
      ["azariah_1945", "azariah_1949"], // 2 Chronicles 23:1
      ["azariah_1977", "azariah_1980"], // 2 Chronicles 29:12
      ["elnathan_2174", "elnathan_2176", "elnathan_2181"], // Ezra 8:16
      ["gazez_1088", "gazez_1089"], // 1 Chronicles 2:46
      ["joah_1982", "joah_1985"], // 2 Chronicles 29:12
      ["jozabad_1695", "jozabad_1698"], // 1 Chronicles 12:20
      ["tahath_1414", "tahath_1416"], // 1 Chronicles 7:20
    ]);
  });

  it("rejects reciprocal ancestry cycles, one-way links and repeated relatives", () => {
    const a = { id: "a", gender: "M", father: { id: "b" }, children: [{ id: "b" }] };
    const b = { id: "b", gender: "M", father: { id: "a" }, children: [{ id: "a" }] };
    expect(() => validateFamilyTree([a, b])).toThrow(/cycle/);
    expect(() => validateFamilyTree([{ id: "a", siblings: [{ id: "b" }] }, { id: "b" }])).toThrow(/siblings/);
    expect(() => validateFamilyTree([{ id: "a", spouses: [{ id: "b" }, { id: "b" }] }, { id: "b", spouses: [{ id: "a" }] }])).toThrow(/spouses/);
  });

  it("keeps aliases together and resolves namesakes to the right family at each passage", () => {
    for (const [id, references] of [
      ["sargon_isa_20_1", [["Sargon", "ISA.20.1"]]],
      ["sennacherib_951", [["Sennacherib", "2KI.18.13"]]],
      ["zarah_294", [["Zarah", "GEN.38.30"], ["Zerah", "GEN.46.12"], ["Zerah", "NUM.26.20"], ["Zara", "MAT.1.3"]]],
      ["zohar_307", [["Zerah", "NUM.26.13"], ["Zerah", "1CH.4.24"]]],
      ["herod_2853", [["Herod", "MAT.14.1"]]],
      ["herod_2970", [["Herod", "ACT.12.1"]]],
      ["barzillai_731", [["Barzillai", "2SA.17.27"]]],
      ["gideon_554", [["Gideon", "JDG.6.11"], ["Jerubbaal", "JDG.7.1"], ["Gedeon", "HEB.11.32"], ["Jerubbesheth", "2SA.11.21"]]],
      ["abimelech_561", [["Abimelech", "JDG.9.53"], ["Abimelech", "2SA.11.21"]]],
      ["deuel_num_1_14", [["Deuel", "NUM.1.14"], ["Reuel", "NUM.2.14"]]],
      ["reuel_357", [["Reuel", "EXO.2.18"], ["Jethro", "EXO.18.2"]]],
      ["jeshua_2036", [["Jeshua", "EZR.3.2"], ["Jeshua", "EZR.10.18"]]],
      ["jeshuah_1764", [["Jeshua", "1CH.24.11"]]],
      ["jehozadak_1318", [["Jehozadak", "1CH.6.14"], ["Jozadak", "EZR.10.18"]]],
      ["hadassah_2645", [["Esther", "EST.2.7"], ["Hadassah", "EST.2.7"], ["Esther", "EST.9.32"]]],
      ["saul_2959", [["Saul", "ACT.13.9"], ["Paul", "ACT.13.9"], ["Mercurius", "ACT.14.12"]]],
      ["simon_2960", [["Simon", "ACT.8.13"]]],
      ["simon_2961", [["Simon", "ACT.9.43"]]],
      ["john_2972", [["John", "ACT.12.12"], ["Mark", "ACT.12.12"]]],
      ["judas_iscariot_2847", [["Iscariot", "JHN.13.26"], ["Judas", "LUK.22.48"]]],
    ] as const) {
      for (const [alias, ref] of references) {
        expect(findGenealogyMatches(shipped, alias, ref).map(p => p.id), ref).toEqual([id]);
      }
    }
    expect(byId.get("sennacherib_951")?.names).toEqual(["Sennacherib"]);
    expect(byId.get("sennacherib_951")?.father?.id).toBe("sargon_isa_20_1");
    expect(byId.get("sargon_isa_20_1")?.children).toEqual([{ id: "sennacherib_951", name: "Sennacherib" }]);
    expect(byId.get("john_2972")?.names).toContain("Mark");
    expect(byId.get("lot_106")?.names[0]).toBe("Lot");
    expect(byId.get("abimelech_561")?.father?.id).toBe("gideon_554");
    expect(byId.get("jeshua_2036")?.father?.id).toBe("jehozadak_1318");
    expect(byId.get("eliasaph_420")?.father?.id).toBe("deuel_num_1_14");
    expect(byId.get("zipporah_358")?.father?.id).toBe("reuel_357");
    expect(findGenealogyMatches(shipped, "Iscariot", "JHN.14.22")).toEqual([]);
  });

  it("checks every reference against the KJV and the reviewed name occurrences against their tokens", () => {
    const { books } = JSON.parse(readFileSync("public/data/kjv.json", "utf8")) as { books: Book[] };
    const verses = new Map<string, string[]>();
    books.forEach((book, b) => book.chapters.forEach((chapter, c) => chapter.verses.forEach(v => {
      verses.set(chapterVerseKey(b, c, v.verse), v.tokens.map(t => normalizeConcordanceWord(t.text).replace(/'s$/i, "")));
    })));
    expect(compact.v.filter(ref => !verses.has(ref))).toEqual([]);
    for (const [id, names] of Object.entries(reviewed)) for (const [name, entry] of Object.entries(names)) {
      const actual = byId.get(id)?.verses?.byName?.find(e => e.name === name);
      expect(actual?.verses ?? [], id).toEqual(entry.verses);
      let count = 0;
      for (const ref of entry.verses) {
        const matches = verses.get(ref)!.filter(t => t === name).length;
        expect(matches, id + " " + ref).toBeGreaterThan(0);
        // Only one occurrence belongs to this profile in these namesake passages.
        const distinctPeople = (ref === "ACT.10.32" && name === "Simon") ||
          (["EZR.2.61", "NEH.7.63"].includes(ref) && name === "Barzillai");
        count += distinctPeople ? 1 : matches;
      }
      expect(actual?.numOccurrences ?? 0, id + " " + name).toBe(count);
    }
  });

  it("resolves every shipped family link to a complete person record", () => {
    const ids = new Set(shipped.map(person => person.id));
    expect(ids.size).toBe(shipped.length);
    const missing = shipped.flatMap(person => [
      person.father, person.mother, ...(person.spouses ?? []),
      ...(person.siblings ?? []), ...(person.children ?? []),
    ].filter(relation => relation && !ids.has(relation.id))
      .map(relation => `${person.id} -> ${relation!.id}`));
    expect(missing).toEqual([]);
  });

  it.each([
    ["Enan", "enan_422", ["NUM.1.15", "NUM.2.29", "NUM.7.78", "NUM.7.83", "NUM.10.27"]],
    ["Peulthai", "peulthai_1826", ["1CH.26.5"]],
    ["Baladan", "baladan_968", ["2KI.20.12", "ISA.39.1"]],
    ["Malchiah", "malchiah_2752", ["JER.38.6"]],
    ["Hanan", "hanan_2720", ["JER.35.4"]],
    ["Cyrenius", "cyrenius_luk_2_2", ["LUK.2.2"]],
  ] as const)("finds the reviewed %s record in its own passages", (name, id, refs) => {
    const person = shipped.find(person => person.id === id)!;
    expect(person).toBeDefined();
    expect(references(person)).toEqual([...refs]);
    expect(person.verses?.totalOccurrences).toBe(refs.length);
    for (const ref of refs) {
      expect(findGenealogyMatches(shipped, name, ref).map(match => match.id)).toEqual([id]);
    }
  });

  it("restores reciprocal family navigation without absorbing namesakes", () => {
    const person = (id: string) => shipped.find(entry => entry.id === id)!;
    for (const [parentId, childId] of [
      ["enan_422", "ahira_421"], ["baladan_968", "berodachbaladan_967"],
      ["obededom_687", "peulthai_1826"], ["hammelech_2736", "malchiah_2752"],
      ["igdaliah_2721", "hanan_2720"],
    ]) {
      expect(person(parentId).children?.some(child => child.id === childId)).toBe(true);
      expect(person(childId).father?.id).toBe(parentId);
    }
    expect(person("peulthai_1826").siblings).toHaveLength(7);
    for (const sibling of person("peulthai_1826").siblings ?? []) {
      expect(person(sibling.id).siblings?.some(entry => entry.id === "peulthai_1826")).toBe(true);
    }
    expect(findGenealogyMatches(shipped, "Hanan", "1CH.8.23").map(p => p.id)).toEqual(["hanan_1519"]);
    expect(findGenealogyMatches(shipped, "Malchiah", "JER.38.1").map(p => p.id)).toEqual(["melchiah_2693"]);
    expect(person("cyrenius_luk_2_2").father).toBeUndefined();
  });

  it("ships the current enrichment without inventing person references anywhere in the dataset", () => {
    expect(compact.x).toBe(GENEALOGY_ENRICHMENT_VERSION);
    expect(shipped.map(p => p.id).sort()).toEqual([...new Set(source.map(p => canonicalGenealogyId(p.id)))].sort());
    const original = new Map(source.map(person => {
      const review = PERSON_REFERENCE_REVIEWS[person.id];
      const changes = reviewed[person.id] ?? {};
      const entries = [...(person.verses?.byName ?? []).filter(e => !(e.name in changes)),
        ...Object.entries(changes).map(([name, entry]) => ({ name, verses: entry.verses }))];
      const refs = entries.flatMap(entry => entry.verses.filter(ref =>
        entry.name !== review?.name || (review.personalReferences
          ? review.personalReferences.includes(ref) : !review.excludedReferences?.includes(ref))));
      return [person.id, new Set(refs)];
    }));
    const mismatches = shipped.filter(person => {
      const actual = references(person);
      const expected = original.get(person.id)!;
      return actual.length !== expected.size || actual.some(reference => !expected.has(reference));
    }).map(person => person.id);
    expect(mismatches).toEqual([]);
  });

  it("keeps the two Eden person records separate from the garden and from each other", () => {
    const eden = shipped.filter(person => person.names.includes("Eden"));
    expect(eden).toHaveLength(2);
    expect(eden.map(person => [person.id, references(person)])).toEqual([
      ["eden_1984", ["2CH.29.12"]],
      ["eden_2010", ["2CH.31.15"]],
    ]);
    expect(genealogyPersonContext(eden[0])).toBe("Father: Joah · Name reference: 2CH 29:12");
    expect(genealogyPersonContext(eden[1])).toBe("Family not recorded · Name reference: 2CH 31:15");
    expect(findGenealogyMatches(shipped, "Eden", "GEN.2.8")).toEqual([]);
    expect(findGenealogyMatches(shipped, "Eden", "2CH.29.12").map(person => person.id)).toEqual(["eden_1984"]);
    expect(findGenealogyMatches(shipped, "Eden", "2CH.31.15").map(person => person.id)).toEqual(["eden_2010"]);
    expect(findGenealogyMatches(shipped, "Eden")).toHaveLength(2);
  });

  it.each(["joseph_1792", "joseph_2312", "mary_2929", "mary_2940"])("preserves the original passages for %s", id => {
    expect(references(shipped.find(person => person.id === id)!)).toEqual(references(source.find(person => person.id === id)!));
  });

  it("normalizes spelling without absorbing another namesake or a place occurrence", () => {
    const books: Book[] = [{ name: "Genesis", chapters: [{ chapter: 1, verses: [
      { verse: 1, tokens: [{ text: "Beth–sheba" }] },
      { verse: 2, tokens: [{ text: "Beth–sheba" }] },
      { verse: 3, tokens: [{ text: "Beth–sheba" }] },
    ] }] }];
    const people: GenealogyPayload = [1, 2].map(verse => ({
      id: `person-${verse}`, names: ["Bethsheba"],
      verses: { byName: [{ name: "Bethsheba", verses: [`GEN.1.${verse}`], numOccurrences: 1 }], first: `GEN.1.${verse}` },
    }));
    const enriched = enrichGenealogyPayload(people, books);
    expect(enriched.map(person => person.names)).toEqual([["Beth-sheba"], ["Beth-sheba"]]);
    expect(enriched.map(references)).toEqual([["GEN.1.1"], ["GEN.1.2"]]);
    expect(enriched.map(person => person.verses?.totalOccurrences)).toEqual([1, 1]);
  });

  it("does not treat a different Jesus occurrence as a Jesus Christ reference", () => {
    const person: GenealogyPerson = { id: "jesus", names: ["Jesus Christ"], verses: {
      byName: [{ name: "Jesus", verses: ["GEN.1.1"] }], first: "GEN.1.1",
    } };
    const books: Book[] = [{ name: "Genesis", chapters: [{ chapter: 1, verses: [
      { verse: 1, tokens: [{ text: "Jesus" }, { text: "Christ" }] },
      { verse: 2, tokens: [{ text: "Jesus" }] },
      { verse: 3, tokens: [{ text: "Christ" }] },
    ] }] }];
    expect(references(enrichGenealogyPayload([person], books)[0])).toEqual(["GEN.1.1"]);
  });
});
