import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveAIDictionaryKey } from "../src/lib/references";
import type { AIDictionaryPayload } from "../src/types/reader";

const dictionary: AIDictionaryPayload = JSON.parse(
  readFileSync("public/references/ai-dictionary.json", "utf8"),
);
const resolve = (term: string) => resolveAIDictionaryKey(dictionary, term);

// Only this punctuation produces an inline link in the reader.
const inlineLink = /\. See '([^']+)'\.$/;

function destinations(key: string) {
  const entry = dictionary[key];
  const labels = [...(entry.relatedEntries ?? []), ...(entry.aliases ?? [])];
  for (const definition of entry.definitions) {
    const label = definition.match(inlineLink)?.[1];
    if (label) labels.push(label);
  }
  return new Set(labels.map(resolve).filter((target): target is string =>
    target !== null && target !== key,
  ));
}

describe("published AI dictionary", () => {
  it("opens every entry and resolves its See and Related links to other entries", () => {
    const problems: string[] = [];
    for (const [key, entry] of Object.entries(dictionary)) {
      if (resolve(key) !== key) problems.push(`Cannot open ${key}`);
      const labels = [...(entry.relatedEntries ?? [])];
      for (const text of entry.definitions) {
        if (!text.includes("See '")) continue;
        const label = text.match(inlineLink)?.[1];
        if (label) labels.push(label);
        else problems.push(`Malformed link in ${key}`);
      }
      for (const label of labels) {
        const target = resolve(label);
        if (!target || target === key) problems.push(`${key} → ${label}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("provides a direct link whenever a definition names a quoted base form", () => {
    const missing: string[] = [];
    for (const [key, entry] of Object.entries(dictionary)) {
      for (const text of entry.definitions) {
        const base = text.match(/\b(?:form|tense|participle|superlative|plural) of '([\w-]+),?'/i)?.[1];
        if (!base) continue;
        const target = resolve(base);
        if (!target || !destinations(key).has(target)) missing.push(`${key} → ${base}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("lists each linked word once under Related and provides a return link", () => {
    const problems: string[] = [];
    for (const [key, entry] of Object.entries(dictionary)) {
      const related = entry.relatedEntries ?? [];
      const listed = new Set(related);
      if (listed.size !== related.length) problems.push(`Duplicate in ${key}`);
      for (const target of destinations(key)) {
        if (!listed.has(target)) problems.push(`Missing ${key} → ${target}`);
        if (!dictionary[target].relatedEntries?.includes(key)) {
          problems.push(`Missing return link from ${target} to ${key}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it.each([
    ["lie", "lies", "lied", "lying", "lieth", "liest", "lay", "lain", "lien"],
    ["lay", "laid", "laying", "layeth"],
    ["love", "loved", "loveth", "loving", "lovest"],
    ["go", "goeth", "going", "gone", "went", "wentest"],
    ["forget", "forgot", "forgat", "forgotten", "forgetteth"],
    ["speak", "spake", "spoken", "speaketh"],
    ["shew", "shewed", "shewing", "sheweth", "showeth"],
    ["child", "child's", "children", "children's"],
    ["pray", "prayed", "prayeth", "prayer", "prayers"],
    ["Abram", "Abraham"],
  ])("cross-links the forms of %s in every direction", (...family) => {
    for (const key of family) {
      const others = family.filter((term) => term !== key);
      expect(dictionary[key].relatedEntries).toEqual(expect.arrayContaining(others));
    }
  });

  it("keeps distinct senses separate when a word belongs to two families", () => {
    expect(destinations("lying")).not.toContain("laying");
    expect(destinations("liar")).not.toContain("lier");
    expect(destinations("saw")).toContain("see");
    expect(destinations("saw")).toContain("sawed");
    expect(destinations("see")).not.toContain("sawed");
    expect(destinations("wind")).not.toContain("wounded");
    expect(destinations("singed")).toContain("singe");
    expect(destinations("singed")).not.toContain("sing");
  });

  it("points foundest to find while keeping found as a related word", () => {
    const definition = dictionary.foundest.definitions.join(" ");
    expect(definition).toMatch(/past tense of 'find'/i);
    expect(definition.match(inlineLink)?.[1]).toBe("find");
    expect(dictionary.foundest.relatedEntries).toContain("found");
  });

  it.each([
    ["abated", "abate"],
    ["abodest", "abide"],
    ["brakest", "break"],
    ["children", "child"],
    ["clothest", "clothe"],
    ["feet", "foot"],
    ["forgotten", "forget"],
    ["fulfilling", "fulfil"],
    ["hasted", "haste"],
    ["loveth", "love"],
    ["menservants", "manservant"],
    ["smallest", "small"],
    ["went", "go"],
    ["womenservants", "womanservant"],
  ])("links %s directly to %s", (form, base) => {
    expect(destinations(form)).toContain(base);
  });

  it("keeps the KJV senses needed by linked forms", () => {
    expect(dictionary.smallest.partOfSpeech).toBe("adjective");
    expect(dictionary.fell.definitions.join(" ")).toMatch(/cut down.*tree/i);
    expect(dictionary.found.definitions.join(" ")).toMatch(/establish/i);
    expect(dictionary.well.definitions.join(" ")).toMatch(/water/i);
    expect(dictionary.let.definitions.join(" ")).toMatch(/permit/i);
    expect(dictionary.let.definitions.join(" ")).toMatch(/hinder/i);
    expect(dictionary.lie.definitions.join(" ")).toMatch(/false/i);
    expect(dictionary.ear.definitions.join(" ")).toMatch(/plow/i);
    expect(dictionary.mars.definitions.join(" ")).toMatch(/Areopagus/);
    expect(destinations("mars")).not.toContain("mar");
  });
});
