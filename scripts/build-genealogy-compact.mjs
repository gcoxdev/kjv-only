import fs from "node:fs";
import { reviewGenealogy } from "./lib/genealogy-review.mjs";
import path from "node:path";

function resolveInputPath(...candidates) {
  const resolved = candidates.map((candidate) => path.resolve(candidate));
  const existing = resolved.find((candidate) => fs.existsSync(candidate));
  if (!existing) {
    throw new Error(`Missing input file. Checked: ${resolved.join(", ")}`);
  }
  return existing;
}

const inputPath = resolveInputPath(
  "data-sources/genealogy.json",
);
const additionsPath = resolveInputPath("data-sources/genealogy-additions.json");
const familyLinksPath = resolveInputPath("data-sources/genealogy-family-links.json");
const reviewsPath = resolveInputPath("data-sources/genealogy-name-reviews.json");
const outputPath = path.resolve("public/references/genealogy.compact.min.json");
const reportPath = path.resolve(".generated/genealogy.build-report.json");
const BOOK_ORDER = [
  "GEN",
  "EXO",
  "LEV",
  "NUM",
  "DEU",
  "JOS",
  "JDG",
  "RUT",
  "1SA",
  "2SA",
  "1KI",
  "2KI",
  "1CH",
  "2CH",
  "EZR",
  "NEH",
  "EST",
  "JOB",
  "PSA",
  "PRO",
  "ECC",
  "SNG",
  "SON",
  "ISA",
  "JER",
  "LAM",
  "EZE",
  "EZK",
  "DAN",
  "HOS",
  "JOL",
  "AMO",
  "OBA",
  "JON",
  "MIC",
  "NAM",
  "HAB",
  "ZEP",
  "HAG",
  "ZEC",
  "MAL",
  "MAT",
  "MAR",
  "MRK",
  "LUK",
  "JHN",
  "JOH",
  "ACT",
  "ROM",
  "1CO",
  "2CO",
  "GAL",
  "EPH",
  "PHP",
  "PHI",
  "COL",
  "1TH",
  "2TH",
  "1TI",
  "2TI",
  "TIT",
  "PHM",
  "HEB",
  "JAS",
  "JAM",
  "1PE",
  "2PE",
  "1JN",
  "2JN",
  "3JN",
  "JUD",
  "REV",
];
const BOOK_ORDER_INDEX = new Map(BOOK_ORDER.map((book, index) => [book, index]));

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value));
}

function deltaEncode(values) {
  return values.map((value, index) => (index === 0 ? value : value - values[index - 1]));
}

function trimTrailingEmpty(values) {
  let index = values.length;
  while (index > 0) {
    const value = values[index - 1];
    const isEmptyArray = Array.isArray(value) && value.length === 0;
    if (
      value === "" ||
      value === 0 ||
      value === -1 ||
      value == null ||
      isEmptyArray
    ) {
      index -= 1;
      continue;
    }
    break;
  }
  return values.slice(0, index);
}

function parseReference(reference) {
  const match = reference.match(/^([1-3]?[A-Z]{2,3})\.(\d+)\.(\d+)$/);
  if (!match) {
    return null;
  }

  return {
    book: match[1],
    chapter: Number.parseInt(match[2], 10),
    verse: Number.parseInt(match[3], 10),
  };
}

function compareReferences(left, right) {
  const parsedLeft = parseReference(left);
  const parsedRight = parseReference(right);

  if (!parsedLeft || !parsedRight) {
    return left.localeCompare(right);
  }

  const leftBookOrder = BOOK_ORDER_INDEX.get(parsedLeft.book) ?? Number.MAX_SAFE_INTEGER;
  const rightBookOrder = BOOK_ORDER_INDEX.get(parsedRight.book) ?? Number.MAX_SAFE_INTEGER;

  if (leftBookOrder !== rightBookOrder) {
    return leftBookOrder - rightBookOrder;
  }

  if (parsedLeft.chapter !== parsedRight.chapter) {
    return parsedLeft.chapter - parsedRight.chapter;
  }

  if (parsedLeft.verse !== parsedRight.verse) {
    return parsedLeft.verse - parsedRight.verse;
  }

  return left.localeCompare(right);
}

// Keep the recovered upstream snapshot unchanged; reviewed local records have
// their own rebuild input and provenance in docs/genealogy-additions.md.
const original = readJson(inputPath);
const additions = readJson(additionsPath);
const source = [...original, ...additions];
const personIds = new Set();
for (const person of source) {
  if (personIds.has(person.id)) {
    throw new Error(`Duplicate genealogy person ID: ${person.id}`);
  }
  personIds.add(person.id);
}

// Reviewed father/son links; preserve the source snapshot and reject conflicts.
const familyLinks = readJson(familyLinksPath);
const peopleById = new Map(source.map(person => [person.id, person]));
for (const { childId, fatherId, verse } of familyLinks) {
  const child = peopleById.get(childId);
  const father = peopleById.get(fatherId);
  if (!child || !father || childId === fatherId || !verse) {
    throw new Error(`Invalid reviewed genealogy link: ${childId} -> ${fatherId}`);
  }
  if (child.father?.id && child.father.id !== fatherId) {
    throw new Error(`Conflicting reviewed father for ${childId}: ${child.father.id}`);
  }
  child.father = { id: fatherId, name: father.names[0] };
  father.children ??= [];
  if (!father.children.some(relation => relation.id === childId)) {
    father.children.push({ id: childId, name: child.names[0], verse });
  }
}

const input = reviewGenealogy(source, readJson(reviewsPath), compareReferences);

const nameIndexes = new Map();
const names = [];

function getNameIndex(name) {
  const existing = nameIndexes.get(name);
  if (existing != null) {
    return existing;
  }
  const next = names.length;
  names.push(name);
  nameIndexes.set(name, next);
  return next;
}

const verseSet = new Set();
for (const person of input) {
  for (const entry of person.verses?.byName ?? []) {
    for (const reference of entry.verses ?? []) {
      verseSet.add(reference);
    }
  }
  for (const relation of person.spouses ?? []) {
    if (relation.verse) {
      verseSet.add(relation.verse);
    }
  }
  for (const relation of person.siblings ?? []) {
    if (relation.verse) {
      verseSet.add(relation.verse);
    }
  }
  for (const relation of person.children ?? []) {
    if (relation.verse) {
      verseSet.add(relation.verse);
    }
  }
}

const verses = [...verseSet].sort(compareReferences);
const verseIndexes = new Map(verses.map((verse, index) => [verse, index]));

function getVerseIndex(verse) {
  const index = verseIndexes.get(verse);
  if (index == null) {
    throw new Error(`Missing verse index for ${verse}`);
  }
  return index;
}

const compact = {
  v: verses,
  w: names,
  p: input.map((person) =>
    trimTrailingEmpty([
      person.id,
      (person.names ?? []).map(getNameIndex),
      person.gender ?? "",
      person.verses
        ? trimTrailingEmpty([
            (person.verses.byName ?? []).map((entry) => {
              const refs = [...(entry.verses ?? [])].sort(compareReferences).map(getVerseIndex);
              return trimTrailingEmpty([
                getNameIndex(entry.name),
                deltaEncode(refs),
                entry.numOccurrences ?? 0,
                entry.numVerses ?? 0,
              ]);
            }),
            person.verses.totalOccurrences ?? 0,
            person.verses.totalVerses ?? 0,
            person.verses.first ? getVerseIndex(person.verses.first) : -1,
          ])
        : 0,
      person.father?.id ?? "",
      person.mother?.id ?? "",
      (person.spouses ?? []).map((relation) =>
        trimTrailingEmpty([
          relation.id,
          relation.verse ? getVerseIndex(relation.verse) : -1,
        ]),
      ),
      (person.siblings ?? []).map((relation) =>
        trimTrailingEmpty([
          relation.id,
          relation.verse ? getVerseIndex(relation.verse) : -1,
        ]),
      ),
      (person.children ?? []).map((relation) =>
        trimTrailingEmpty([
          relation.id,
          relation.verse ? getVerseIndex(relation.verse) : -1,
        ]),
      ),
    ]),
  ),
};

writeJson(outputPath, compact);

const outputSize = fs.statSync(outputPath).size;
const inputSize = fs.statSync(inputPath).size + fs.statSync(additionsPath).size + fs.statSync(familyLinksPath).size + fs.statSync(reviewsPath).size;

fs.mkdirSync(path.dirname(reportPath), { recursive: true });
writeJson(reportPath, {
  inputPath: path.relative(process.cwd(), inputPath),
  additionsPath: path.relative(process.cwd(), additionsPath),
  familyLinksPath: path.relative(process.cwd(), familyLinksPath),
  reviewsPath: path.relative(process.cwd(), reviewsPath),
  redirectedPersonCount: source.length - input.length,
  outputPath: path.relative(process.cwd(), outputPath),
  inputSize,
  outputSize,
  savedBytes: inputSize - outputSize,
  personCount: input.length,
  originalPersonCount: original.length,
  addedPersonCount: additions.length,
  reviewedFamilyLinkCount: familyLinks.length,
  verseCount: verses.length,
  nameCount: names.length,
});
