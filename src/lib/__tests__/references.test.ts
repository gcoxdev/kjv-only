import { describe, expect, it } from "vitest";

import {
  decodeConcordanceReferences,
  normalizeConcordanceWord,
  resolveAIDictionaryKey,
  resolveAIDictionaryPhraseKey,
  resolveAIDictionaryPhraseKeyForToken,
  resolveBibleWordBookKey,
  resolveConcordanceKey,
  resolvePhraseKey,
  resolvePhraseKeyForToken,
  resolveUnitsKey,
} from "@/lib/references";
import type {
  AIDictionaryPayload,
  ConcordancePayload,
  PhrasesPayload,
  UnitsPayload,
} from "@/types/reader";

describe("concordance helpers", () => {
  const concordance: ConcordancePayload = {
    verses: ["GEN.1.1", "GEN.1.2", "GEN.1.3"],
    words: {
      The: [0, 1, 1],
      faith: [2],
    },
  };

  it("resolves keys case-insensitively and trims punctuation", () => {
    expect(resolveConcordanceKey(concordance, "\"the,\"")).toBe("The");
    expect(resolveConcordanceKey(concordance, "FAITH")).toBe("faith");
    expect(resolveConcordanceKey(concordance, "...")).toBeNull();
  });

  it("normalizes dash variants for concordance lookups", () => {
    const payload: ConcordancePayload = {
      verses: ["2SA.11.3"],
      words: {
        "Bath-sheba": [0],
      },
    };

    expect(normalizeConcordanceWord("Bath–sheba")).toBe("Bath-sheba");
    expect(resolveConcordanceKey(payload, "Bath–sheba")).toBe("Bath-sheba");
  });

  it("decodes delta-encoded references", () => {
    expect(decodeConcordanceReferences(concordance, "The")).toEqual([
      "GEN.1.1",
      "GEN.1.2",
      "GEN.1.3",
    ]);
  });

  it("resolves units by singular, plural, and aliases", () => {
    const units: UnitsPayload = {
      Cubit: {
        category: "length",
        summary: "Length",
        approximate: "About 18 inches",
        aliases: ["cubits"],
      },
      Penny: {
        category: "currency",
        summary: "Money",
        approximate: "A laborer's wage",
        aliases: ["pennies", "denarius"],
      },
    };

    expect(resolveUnitsKey(units, "Cubit")).toBe("Cubit");
    expect(resolveUnitsKey(units, "cubits")).toBe("Cubit");
    expect(resolveUnitsKey(units, "denarius")).toBe("Penny");
  });

  it("preserves first-entry precedence for indexed unit aliases", () => {
    const units: UnitsPayload = {
      Earlier: {
        category: "currency",
        summary: "Alias entry",
        approximate: "One unit",
        aliases: ["measure"],
      },
      measure: {
        category: "length",
        summary: "Later key",
        approximate: "One unit",
      },
    };

    expect(resolveUnitsKey(units, "measure")).toBe("Earlier");
    expect(resolveUnitsKey(units, "measure")).toBe("Earlier");
  });

  it("resolves phrases by exact text and aliases", () => {
    const phrases: PhrasesPayload = {
      "by and by": {
        meaning: "Immediately",
        aliases: ["anon"],
      },
      "god forbid": {
        meaning: "Certainly not",
      },
    };

    expect(resolvePhraseKey(phrases, "By and by")).toBe("by and by");
    expect(resolvePhraseKey(phrases, "anon")).toBe("by and by");
    expect(resolvePhraseKey(phrases, "God forbid")).toBe("god forbid");
  });

  it("preserves first-entry precedence for indexed phrase aliases", () => {
    const phrases: PhrasesPayload = {
      "earlier entry": {
        meaning: "Alias match",
        aliases: ["chosen phrase"],
      },
      "chosen phrase": {
        meaning: "Later key match",
      },
    };

    expect(resolvePhraseKey(phrases, "Chosen phrase")).toBe("earlier entry");
    expect(resolvePhraseKey(phrases, "Chosen phrase")).toBe("earlier entry");
  });

  it("resolves AI dictionary entries by case, singular, and aliases", () => {
    const aiDictionary: AIDictionaryPayload = {
      prevent: {
        definitions: ["To go before."],
        aliases: ["prevented", "preventeth"],
      },
      quick: {
        definitions: ["Living; alive."],
      },
    };

    expect(resolveAIDictionaryKey(aiDictionary, "Prevent")).toBe("prevent");
    expect(resolveAIDictionaryKey(aiDictionary, "preventeth")).toBe("prevent");
    expect(resolveAIDictionaryKey(aiDictionary, "quick")).toBe("quick");
  });

  it("prefers exact AI dictionary entry matches over singular fallback", () => {
    const aiDictionary: AIDictionaryPayload = {
      baptism: {
        definitions: ["Singular entry."],
      },
      baptisms: {
        definitions: ["Plural entry."],
      },
    };

    expect(resolveAIDictionaryKey(aiDictionary, "baptisms")).toBe("baptisms");
  });

  it("preserves an available possessive entry without treating quotes as possessives", () => {
    const dictionary: AIDictionaryPayload = {
      jesus: { definitions: ["A name."] },
      "Jesus'": { definitions: ["Possessive form of 'jesus'. See 'jesus'."] },
      kings: { definitions: ["Rulers."] },
    };

    expect(resolveAIDictionaryKey(dictionary, "Jesus'")).toBe("Jesus'");
    expect(resolveAIDictionaryKey(dictionary, "JESUS’,")).toBe("Jesus'");
    expect(resolveAIDictionaryKey(dictionary, "‘Jesus’")).toBe("jesus");
    expect(resolveAIDictionaryKey(dictionary, "'Jesus'")).toBe("jesus");
    expect(resolveAIDictionaryKey(dictionary, "kings’")).toBe("kings");
  });

  it("prefers divine-name alias matches before lowercase common nouns", () => {
    const aiDictionary: AIDictionaryPayload = {
      god: {
        definitions: ["A false deity or figurative god."],
      },
      GOD: {
        definitions: ["The one true God."],
        aliases: ["God"],
      },
      lord: {
        definitions: ["A human lord or master."],
      },
      LORD: {
        definitions: ["The covenant name of God in caps."],
        aliases: ["Lord"],
      },
    };

    expect(resolveAIDictionaryKey(aiDictionary, "God")).toBe("GOD");
    expect(resolveAIDictionaryKey(aiDictionary, "god")).toBe("god");
    expect(resolveAIDictionaryKey(aiDictionary, "Lord")).toBe("LORD");
    expect(resolveAIDictionaryKey(aiDictionary, "lord")).toBe("lord");
  });

  it("resolves AI dictionary phrases by exact text and aliases", () => {
    const aiDictionary: AIDictionaryPayload = {
      "take no thought": {
        partOfSpeech: "phrase",
        definitions: ["Do not be anxious."],
        aliases: ["be not anxious"],
      },
      "god forbid": {
        partOfSpeech: "phrase",
        definitions: ["May it never be."],
      },
    };

    expect(resolveAIDictionaryPhraseKey(aiDictionary, "Take no thought")).toBe(
      "take no thought",
    );
    expect(resolveAIDictionaryPhraseKey(aiDictionary, "be not anxious")).toBe(
      "take no thought",
    );
    expect(resolveAIDictionaryPhraseKey(aiDictionary, "God forbid")).toBe(
      "god forbid",
    );
  });

  it("preserves first-entry precedence for indexed AI phrase aliases", () => {
    const aiDictionary: AIDictionaryPayload = {
      "earlier entry": {
        definitions: ["Alias match."],
        aliases: ["chosen phrase"],
      },
      "chosen phrase": {
        definitions: ["Later key match."],
      },
    };

    expect(resolveAIDictionaryPhraseKey(aiDictionary, "Chosen phrase")).toBe(
      "earlier entry",
    );
    expect(resolveAIDictionaryPhraseKey(aiDictionary, "Chosen phrase")).toBe(
      "earlier entry",
    );
  });

  it("keeps Bible word-book exact-key priority ahead of aliases", () => {
    const bibleWordBook = {
      Earlier: {
        meaning: "Alias entry",
        body: "Alias entry.",
        aliases: ["Adam"],
      },
      Adam: {
        meaning: "Exact entry",
        body: "Exact entry.",
      },
    };

    expect(resolveBibleWordBookKey(bibleWordBook, "Adam")).toBe("Adam");
    expect(resolveBibleWordBookKey(bibleWordBook, "Adam")).toBe("Adam");
  });

  it("resolves AI dictionary phrase matches from a clicked token context", () => {
    const aiDictionary: AIDictionaryPayload = {
      "quit you like men": {
        partOfSpeech: "phrase",
        definitions: ["Conduct yourselves bravely."],
      },
    };
    const verseTokens = [
      { text: "Watch" },
      { text: "ye," },
      { text: "stand" },
      { text: "fast" },
      { text: "in" },
      { text: "the" },
      { text: "faith," },
      { text: "quit" },
      { text: "you" },
      { text: "like" },
      { text: "men," },
      { text: "be" },
      { text: "strong." },
    ];

    expect(resolveAIDictionaryPhraseKeyForToken(aiDictionary, verseTokens, 9)).toBe(
      "quit you like men",
    );
  });

  it("resolves phrase matches from a clicked token context", () => {
    const phrases: PhrasesPayload = {
      "quit you like men": {
        meaning: "Behave bravely",
      },
    };
    const verseTokens = [
      { text: "Watch" },
      { text: "ye," },
      { text: "stand" },
      { text: "fast" },
      { text: "in" },
      { text: "the" },
      { text: "faith," },
      { text: "quit" },
      { text: "you" },
      { text: "like" },
      { text: "men," },
      { text: "be" },
      { text: "strong." },
    ];

    expect(resolvePhraseKeyForToken(phrases, verseTokens, 8)).toBe(
      "quit you like men",
    );
  });
});
