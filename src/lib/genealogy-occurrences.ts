import type { VerseToken } from "../types/bible.ts";
import { normalizeConcordanceWord } from "./references.ts";

// The order is specific to the KJV text. Never derive it from popularity,
// alphabetical order, or the order in which profiles happen to be loaded.
type NameOccurrences = {
  reference: string;
  name: string;
  ids: string[];
  labelPosition?: boolean;
};

export const GENEALOGY_OCCURRENCES: NameOccurrences[] = [
  // The list position is the only distinction available in search results.
  { reference: "2CH.21.2", name: "Azariah", ids: ["azariah_1939", "azariah_1942"], labelPosition: true },
  { reference: "EZR.8.16", name: "Elnathan", ids: ["elnathan_2174", "elnathan_2176", "elnathan_2181"], labelPosition: true },
  { reference: "1CH.12.20", name: "Jozabad", ids: ["jozabad_1695", "jozabad_1698"], labelPosition: true },

  // The Israelite and Judahite kings occur in different orders in parallel accounts.
  { reference: "2KI.1.17", name: "Jehoram", ids: ["jehoram_896", "jehoram_894"] },
  { reference: "2CH.22.6", name: "Jehoram", ids: ["jehoram_894", "jehoram_896"] },
  { reference: "2KI.14.1", name: "Joash", ids: ["joash_918", "joash_908"] },
  { reference: "2KI.14.23", name: "Joash", ids: ["joash_908", "joash_918"] },
  { reference: "2CH.25.23", name: "Joash", ids: ["joash_918", "joash_908"] },
  { reference: "2CH.25.25", name: "Joash", ids: ["joash_908", "joash_918"] },

  // Parents, children and spouses identified in the verses.
  { reference: "1CH.2.46", name: "Gazez", ids: ["gazez_1088", "gazez_1089"] },
  { reference: "1CH.7.20", name: "Tahath", ids: ["tahath_1414", "tahath_1416"] },
  { reference: "2CH.23.1", name: "Azariah", ids: ["azariah_1945", "azariah_1949"] },
  { reference: "2CH.29.12", name: "Azariah", ids: ["azariah_1977", "azariah_1980"] },
  { reference: "2CH.29.12", name: "Joah", ids: ["joah_1982", "joah_1985"] },
  { reference: "EZR.2.61", name: "Barzillai", ids: ["barzillai_2123", "barzillai_731"] },
  { reference: "NEH.7.63", name: "Barzillai", ids: ["barzillai_2123", "barzillai_731"] },
  { reference: "JER.38.1", name: "Pashur", ids: ["pashur_2751", "pashur_2692"] },
  { reference: "LUK.6.16", name: "Judas", ids: ["lebbaeus_2845", "judas_iscariot_2847"] },
  { reference: "JHN.19.25", name: "Mary", ids: ["mary_2940", "mary_magdalene_2862"] },
  { reference: "ACT.10.32", name: "Simon", ids: ["simon_2832", "simon_2961"] },
];

const occurrencesByVerse = new Map(GENEALOGY_OCCURRENCES.map(({ reference, name, ids }) =>
  [`${reference}:${name.toLowerCase()}`, ids],
));

export function genealogyIdAtOccurrence(
  reference: string,
  normalizedName: string,
  tokens?: VerseToken[] | null,
  tokenIndex?: number | null,
) {
  if (!tokens || tokenIndex == null) return;
  const ids = occurrencesByVerse.get(`${reference}:${normalizedName}`);
  if (!ids) return;
  const positions = tokens.flatMap((token, index) =>
    normalizeConcordanceWord(token.text).toLowerCase() === normalizedName ? [index] : []);
  if (positions.length !== ids.length) return;
  return ids[positions.indexOf(tokenIndex)];
}
