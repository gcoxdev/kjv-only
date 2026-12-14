import { applyGenealogyReferenceCorrections } from "./genealogy-reference-corrections.ts";
import { chapterVerseKey, normalizeConcordanceWord } from "./references.ts";
import type { Book } from "../types/bible.ts";
import type {
  GenealogyCompactPayload,
  GenealogyParentRef,
  GenealogyPayload,
  GenealogyPerson,
  GenealogyRelation,
  GenealogyVerseByName,
} from "../types/reader.ts";

export const GENEALOGY_ENRICHMENT_VERSION = "20261213-genealogy-identities-2";

function expandDelta(values: number[]) {
  let runningTotal = 0;
  return values.map((value, index) => {
    if (index === 0) {
      runningTotal = value;
      return value;
    }
    runningTotal += value;
    return runningTotal;
  });
}

function decodeReferences(
  compact: GenealogyCompactPayload,
  values: number[] | undefined,
) {
  if (!values || values.length === 0) {
    return [] as string[];
  }
  return expandDelta(values)
    .map((index) => compact.v[index])
    .filter((value): value is string => Boolean(value));
}

function decodeRelation(
  compact: GenealogyCompactPayload,
  peopleById: Map<string, GenealogyPerson>,
  relationValue: [string, number?],
): GenealogyRelation {
  const [id, verseIndex] = relationValue;
  return {
    id,
    name: compact.n?.[id] ?? peopleById.get(id)?.names[0] ?? id,
    verse:
      typeof verseIndex === "number" && verseIndex >= 0 ? compact.v[verseIndex] : undefined,
  };
}

function decodeParent(
  compact: GenealogyCompactPayload,
  peopleById: Map<string, GenealogyPerson>,
  id: string | undefined,
): GenealogyParentRef | undefined {
  if (!id) {
    return undefined;
  }
  return {
    id,
    name: compact.n?.[id] ?? peopleById.get(id)?.names[0] ?? id,
  };
}

function dedupeReferences(references: string[]) {
  return [...new Set(references)];
}

function upsertByNameEntry(
  entries: GenealogyVerseByName[],
  nextEntry: GenealogyVerseByName,
) {
  const existingIndex = entries.findIndex((entry) => entry.name === nextEntry.name);
  if (existingIndex < 0) {
    entries.push(nextEntry);
    return;
  }
  entries[existingIndex] = nextEntry;
}

function collapseGenealogyNameVariant(rawName: string) {
  return normalizeConcordanceWord(rawName).toLowerCase().replace(/-/g, "");
}

type MutableReferenceData = Map<string, number>;

function referencesForPerson(data: MutableReferenceData, references: Set<string>) {
  const verses = [...data.keys()].filter(reference => references.has(reference));
  return {
    verses,
    occurrences: verses.reduce((count, reference) => count + (data.get(reference) ?? 0), 0),
  };
}

function collectGenealogyCorpusData(
  books: Book[],
  people: GenealogyPayload,
) {
  const candidateNames = new Set<string>();
  for (const person of people) {
    for (const name of [
      ...person.names,
      ...(person.verses?.byName ?? []).map((entry) => entry.name),
    ]) {
      const collapsed = collapseGenealogyNameVariant(name);
      if (collapsed) {
        candidateNames.add(collapsed);
      }
    }
  }

  const index = new Map<
    string,
    {
      displayForms: Map<string, number>;
    }
  >();
  const jesus: MutableReferenceData = new Map();
  const christ: MutableReferenceData = new Map();
  const jesusChrist: MutableReferenceData = new Map();
  const immanuel: MutableReferenceData = new Map();
  const emmanuel: MutableReferenceData = new Map();

  for (let bookIndex = 0; bookIndex < books.length; bookIndex += 1) {
    const book = books[bookIndex];
    for (let chapterIndex = 0; chapterIndex < book.chapters.length; chapterIndex += 1) {
      const chapter = book.chapters[chapterIndex];
      for (const verse of chapter.verses) {
        const reference = chapterVerseKey(bookIndex, chapterIndex, verse.verse);
        const normalizedTokens: string[] = [];
        for (const token of verse.tokens) {
          const normalizedWord = normalizeConcordanceWord(token.text);
          if (!normalizedWord) {
            continue;
          }
          normalizedTokens.push(normalizedWord.toLowerCase());
          const collapsed = collapseGenealogyNameVariant(normalizedWord);
          if (
            !collapsed ||
            !candidateNames.has(collapsed) ||
            !/[a-z]/i.test(normalizedWord)
          ) {
            continue;
          }

          const existing = index.get(collapsed);
          if (existing) {
            existing.displayForms.set(
              normalizedWord,
              (existing.displayForms.get(normalizedWord) ?? 0) + 1,
            );
          } else {
            index.set(collapsed, {
              displayForms: new Map([[normalizedWord, 1]]),
            });
          }
        }

        let jesusInVerse = 0;
        let christInVerse = 0;
        let jesusChristInVerse = 0;
        let immanuelInVerse = 0;
        let emmanuelInVerse = 0;
        for (let index = 0; index < normalizedTokens.length; index += 1) {
          const word = normalizedTokens[index];
          if (word === "jesus" && normalizedTokens[index + 1] !== "christ") {
            jesusInVerse += 1;
          }
          if (word === "christ" && normalizedTokens[index - 1] !== "jesus") {
            christInVerse += 1;
          }
          if (word === "jesus" && normalizedTokens[index + 1] === "christ") {
            jesusChristInVerse += 1;
          }
          if (word === "immanuel") {
            immanuelInVerse += 1;
          }
          if (word === "emmanuel") {
            emmanuelInVerse += 1;
          }
        }

        for (const [data, occurrences] of [
          [jesus, jesusInVerse],
          [christ, christInVerse],
          [jesusChrist, jesusChristInVerse],
          [immanuel, immanuelInVerse],
          [emmanuel, emmanuelInVerse],
        ] as Array<[MutableReferenceData, number]>) {
          if (occurrences > 0) {
            data.set(reference, occurrences);
          }
        }
      }
    }
  }

  return {
    tokenVariantIndex: index,
    jesus,
    christ,
    jesusChrist,
    immanuel,
    emmanuel,
  };
}

function canonicalizeGenealogyPersonNames(
  person: GenealogyPerson,
  tokenVariantIndex: ReturnType<
    typeof collectGenealogyCorpusData
  >["tokenVariantIndex"],
) {
  const canonicalByName: GenealogyVerseByName[] = [];
  const sourceByName = person.verses?.byName ?? [];
  const aliasesInOrder = [...person.names, ...sourceByName.map((entry) => entry.name)];
  const nextNames: string[] = [];

  for (const alias of aliasesInOrder) {
    const collapsed = collapseGenealogyNameVariant(alias);
    if (!collapsed) {
      continue;
    }

    const tokenData = tokenVariantIndex.get(collapsed);
    const canonicalName = tokenData
      ? [...tokenData.displayForms.entries()]
          // A common word can outnumber a personal name (Mark, Lot, Ram).
          .filter(([form]) => !/^[A-Z]/.test(alias) || /^[A-Z]/.test(form))
          .sort(
            (left, right) =>
              Number(right[0].includes("-")) - Number(left[0].includes("-")) ||
              right[1] - left[1] ||
              left[0].localeCompare(right[0]),
          )[0]?.[0] ?? alias
      : alias;

    if (!nextNames.includes(canonicalName)) {
      nextNames.push(canonicalName);
    }

    const matchingEntries = sourceByName.filter(
      (entry) => collapseGenealogyNameVariant(entry.name) === collapsed,
    );
    // Corpus spellings may normalize a name, but a word occurrence is not
    // evidence that it refers to this person rather than a namesake or place.
    const verses = dedupeReferences(matchingEntries.flatMap((entry) => entry.verses));
    const numOccurrences = Math.max(
      ...matchingEntries.map((entry) => entry.numOccurrences ?? entry.verses.length),
      verses.length,
    );

    if (verses.length > 0) {
      upsertByNameEntry(canonicalByName, {
        name: canonicalName,
        verses,
        numOccurrences: numOccurrences || undefined,
        numVerses: verses.length,
      });
    }
  }

  const totalVerses = dedupeReferences(canonicalByName.flatMap((entry) => entry.verses));

  return {
    ...person,
    names: nextNames.length > 0 ? nextNames : person.names,
    verses: person.verses
      ? {
          ...person.verses,
          byName: canonicalByName,
          totalOccurrences:
            canonicalByName.reduce(
              (count, entry) => count + (entry.numOccurrences ?? entry.verses.length),
              0,
            ) || undefined,
          totalVerses: totalVerses.length || undefined,
          first: person.verses.first ?? totalVerses[0],
        }
      : person.verses,
  };
}

export function decodeGenealogyPayload(compact: GenealogyCompactPayload): GenealogyPayload {
  const isCorpusEnriched = Boolean(compact.x);
  const people = compact.p.map((personValue): GenealogyPerson => {
    const [
      id,
      nameIndexes,
      gender = "",
      versesValue = 0,
      fatherId = "",
      motherId = "",
      spouses = [],
      siblings = [],
      children = [],
    ] = personValue;

    const names = (nameIndexes ?? [])
      .map((index) => compact.w[index])
      .filter((value): value is string => Boolean(value));

    const person: GenealogyPerson = {
      id,
      names,
    };

    if (gender) {
      person.gender = gender;
    }
    if (versesValue && Array.isArray(versesValue)) {
      const [byNameValues = [], totalOccurrences = 0, totalVerses = 0, firstVerse = -1] =
        versesValue;
      const byName = byNameValues
        .map((entry): GenealogyVerseByName | null => {
          const [nameIndex, encodedVerses = [], numOccurrences = 0, numVerses = 0] = entry;
          const name = compact.w[nameIndex];
          if (!name) {
            return null;
          }
          const decodedVerses = decodeReferences(compact, encodedVerses);
          if (decodedVerses.length === 0) {
            return null;
          }
          return {
            name,
            verses: decodedVerses,
            numOccurrences: numOccurrences || undefined,
            numVerses: numVerses || undefined,
          };
        })
        .filter((entry): entry is GenealogyVerseByName => Boolean(entry));

      const allVerses = dedupeReferences(byName.flatMap((entry) => entry.verses));
      const primaryName = names[0] ?? "";
      if (
        !isCorpusEnriched &&
        primaryName &&
        !byName.some((entry) => entry.name === primaryName && entry.verses.length > 0) &&
        allVerses.length > 0
      ) {
        upsertByNameEntry(byName, {
          name: primaryName,
          verses: allVerses,
          numOccurrences: totalOccurrences || undefined,
          numVerses: totalVerses || undefined,
        });
      }

      if (
        !isCorpusEnriched &&
        names.includes("Jesus Christ") &&
        allVerses.length > 0
      ) {
        upsertByNameEntry(byName, {
          name: "Jesus Christ",
          verses: allVerses,
          numOccurrences: totalOccurrences || undefined,
          numVerses: totalVerses || undefined,
        });
        upsertByNameEntry(byName, {
          name: "Christ",
          verses: allVerses,
          numOccurrences: totalOccurrences || undefined,
          numVerses: totalVerses || undefined,
        });
      }

      person.verses = {
        byName,
        totalOccurrences: totalOccurrences || undefined,
        totalVerses: totalVerses || undefined,
        first: firstVerse >= 0 ? compact.v[firstVerse] : undefined,
      };
    }

    if (fatherId) {
      person.father = { id: fatherId, name: fatherId };
    }
    if (motherId) {
      person.mother = { id: motherId, name: motherId };
    }

    if (Array.isArray(spouses) && spouses.length > 0) {
      person.spouses = spouses.map(([relationId, verseIndex]) => ({
        id: relationId,
        name: relationId,
        verse:
          typeof verseIndex === "number" && verseIndex >= 0 ? compact.v[verseIndex] : undefined,
      }));
    }
    if (Array.isArray(siblings) && siblings.length > 0) {
      person.siblings = siblings.map(([relationId, verseIndex]) => ({
        id: relationId,
        name: relationId,
        verse:
          typeof verseIndex === "number" && verseIndex >= 0 ? compact.v[verseIndex] : undefined,
      }));
    }
    if (Array.isArray(children) && children.length > 0) {
      person.children = children.map(([relationId, verseIndex]) => ({
        id: relationId,
        name: relationId,
        verse:
          typeof verseIndex === "number" && verseIndex >= 0 ? compact.v[verseIndex] : undefined,
      }));
    }

    return person;
  });

  const peopleById = new Map(people.map((person) => [person.id, person]));

  for (const [index, person] of people.entries()) {
    const compactPerson = compact.p[index];
    const spouses = compactPerson[6] ?? [];
    const siblings = compactPerson[7] ?? [];
    const children = compactPerson[8] ?? [];

    person.father = decodeParent(compact, peopleById, person.father?.id);
    person.mother = decodeParent(compact, peopleById, person.mother?.id);
    if (Array.isArray(spouses) && spouses.length > 0) {
      person.spouses = spouses.map((relation) =>
        decodeRelation(compact, peopleById, relation),
      );
    }
    if (Array.isArray(siblings) && siblings.length > 0) {
      person.siblings = siblings.map((relation) =>
        decodeRelation(compact, peopleById, relation),
      );
    }
    if (Array.isArray(children) && children.length > 0) {
      person.children = children.map((relation) =>
        decodeRelation(compact, peopleById, relation),
      );
    }
    if (compact.u?.includes(person.id)) {
      person.verses = undefined;
    }
  }

  return people;
}

export function enrichGenealogyPayload(
  people: GenealogyPayload,
  books: Book[],
): GenealogyPayload {
  people = applyGenealogyReferenceCorrections(people, books);
  const corpusData = collectGenealogyCorpusData(books, people);

  return people.map((person) => {
    const canonicalPerson = canonicalizeGenealogyPersonNames(person, corpusData.tokenVariantIndex);

    if (!canonicalPerson.names.includes("Jesus Christ")) {
      return canonicalPerson;
    }

    // Split titles/aliases only within this record's supported passages.
    // Other people named Jesus must not be absorbed into these buckets.
    const references = new Set((person.verses?.byName ?? []).flatMap(entry => entry.verses));
    const jesusData = referencesForPerson(corpusData.jesus, references);
    const christData = referencesForPerson(corpusData.christ, references);
    const jesusChristData = referencesForPerson(corpusData.jesusChrist, references);
    const immanuelData = referencesForPerson(corpusData.immanuel, references);
    const emmanuelData = referencesForPerson(corpusData.emmanuel, references);

    const byName = [...(canonicalPerson.verses?.byName ?? [])].filter(
      (entry) => !["Jesus", "Christ", "Jesus Christ"].includes(entry.name),
    );
    const existingByName = new Map(byName.map((entry) => [entry.name, entry]));
    const combinedVerses = dedupeReferences([
      ...(canonicalPerson.verses?.byName ?? [])
        .filter((entry) => !["Jesus", "Christ", "Jesus Christ"].includes(entry.name))
        .flatMap((entry) => entry.verses),
      ...jesusChristData.verses,
      ...immanuelData.verses,
      ...emmanuelData.verses,
    ]);

    if (jesusData.verses.length > 0) {
      upsertByNameEntry(byName, {
        name: "Jesus",
        verses: jesusData.verses,
        numOccurrences: jesusData.occurrences || undefined,
        numVerses: jesusData.verses.length,
      });
    }

    if (christData.verses.length > 0) {
      upsertByNameEntry(byName, {
        name: "Christ",
        verses: christData.verses,
        numOccurrences: christData.occurrences || undefined,
        numVerses: christData.verses.length,
      });
    }

    if (immanuelData.verses.length > 0) {
      const existingImmanuelEntry = existingByName.get("Immanuel");
      const verses = dedupeReferences([
        ...(existingImmanuelEntry?.verses ?? []),
        ...immanuelData.verses,
      ]);
      upsertByNameEntry(byName, {
        name: "Immanuel",
        verses,
        numOccurrences: Math.max(existingImmanuelEntry?.numOccurrences ?? 0, immanuelData.occurrences) || undefined,
        numVerses: verses.length,
      });
    }

    if (emmanuelData.verses.length > 0) {
      const existingEmmanuelEntry = existingByName.get("Emmanuel");
      const verses = dedupeReferences([
        ...(existingEmmanuelEntry?.verses ?? []),
        ...emmanuelData.verses,
      ]);
      upsertByNameEntry(byName, {
        name: "Emmanuel",
        verses,
        numOccurrences: Math.max(existingEmmanuelEntry?.numOccurrences ?? 0, emmanuelData.occurrences) || undefined,
        numVerses: verses.length,
      });
    }

    if (combinedVerses.length > 0) {
      const combinedOccurrences =
        jesusChristData.occurrences + immanuelData.occurrences + emmanuelData.occurrences;
      upsertByNameEntry(byName, {
        name: "Jesus Christ",
        verses: combinedVerses,
        numOccurrences: combinedOccurrences || undefined,
        numVerses: combinedVerses.length,
      });
    }

    const allReferences = dedupeReferences(byName.flatMap(entry => entry.verses));
    const totalOccurrences = jesusData.occurrences + christData.occurrences +
      jesusChristData.occurrences + immanuelData.occurrences + emmanuelData.occurrences;

    return {
      ...person,
      ...canonicalPerson,
      verses: {
        byName,
        totalOccurrences:
          totalOccurrences || canonicalPerson.verses?.totalOccurrences || undefined,
        totalVerses: allReferences.length || undefined,
        first: canonicalPerson.verses?.first ?? allReferences[0],
      },
    };
  });
}
