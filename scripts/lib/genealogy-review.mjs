import assert from "node:assert/strict";
import {
  canonicalGenealogyId,
  COPIED_GENEALOGY_IDS,
  GENEALOGY_ID_ALIASES,
} from "../../src/lib/genealogy-identities.ts";

// These targets are missing in one copy of each family. The other copy and
// the reciprocal parent/child link both identify the intended profile.
const missingTargets = new Map([
  ["eliud_2823", "eliud_2824"], ["melchi_2886", "melchi_2887"],
  ["hananiah_1121", "hananiah_1122"], ["meshullam_1120", "meshullam_1121"],
  ["shelomith_1122", "shelomith_1123"], ["berechiah_1126", "berechiah_1127"],
  ["hasadiah_1127", "hasadiah_1128"], ["hashubah_1124", "hashubah_1125"],
  ["jushabhesed_1128", "jushabhesed_1129"], ["ohel_1125", "ohel_1126"],
  ["abiud_2818", "abiud_2819"],
]);

const lists = ["spouses", "siblings", "children"];

function family(person) {
  return [
    person.father?.id, person.mother?.id,
    ...lists.map(key => (person[key] ?? []).map(r => [r.id, r.verse]).sort()),
  ];
}

function replaceNameReferences(person, changes, compareReferences) {
  const entries = new Map(person.verses.byName.map(entry => [entry.name, entry]));
  for (const [name, { verses, numOccurrences }] of Object.entries(changes)) {
    assert(person.names.includes(name) || entries.has(name), `Unexpected alias: ${person.id} / ${name}`);
    assert.equal(new Set(verses).size, verses.length);
    assert(numOccurrences >= verses.length);
    if (verses.length) entries.set(name, { name, verses, numOccurrences, numVerses: verses.length });
    else entries.delete(name);
  }
  const byName = [...entries.values()];
  const refs = new Set(byName.flatMap(entry => entry.verses));
  person.verses = {
    byName,
    totalOccurrences: byName.reduce((sum, entry) => sum + entry.numOccurrences, 0),
    totalVerses: refs.size,
    first: [...refs].sort(compareReferences)[0],
  };
}

// Only operate on freshly read build inputs. Never infer a merge from names,
// a shared passage or a numeric ID offset.
export function reviewGenealogy(source, changes, compareReferences) {
  const byId = new Map(source.map(person => [person.id, person]));
  const get = id => {
    const person = byId.get(id);
    assert(person, `Missing genealogy profile: ${id}`);
    return person;
  };
  for (const id of missingTargets.keys()) assert(!byId.has(id), `Recheck restored target: ${id}`);
  for (const person of source) {
    for (const relative of [person.father, person.mother, ...lists.flatMap(key => person[key] ?? [])]) {
      if (!relative?.id) continue;
      relative.id = canonicalGenealogyId(missingTargets.get(relative.id) ?? relative.id);
    }
  }
  for (const [oldId, id] of GENEALOGY_ID_ALIASES) {
    const copy = get(oldId);
    const kept = get(id);
    assert(!GENEALOGY_ID_ALIASES.has(id), `Chained genealogy redirect: ${id}`);
    assert.equal(copy.gender, kept.gender, oldId);
    if (!COPIED_GENEALOGY_IDS.has(oldId)) continue;
    assert.deepEqual(copy.names, kept.names, oldId);
    assert.deepEqual(family(copy), family(kept), oldId);
    // Judas's two source lists differ within the Iscariot bucket. Replace
    // that bucket from the KJV, including the four occurrences in John.
    const retained = p => p.verses.byName.filter(e => id !== "judas_iscariot_2847" || e.name !== "Iscariot");
    assert.deepEqual(retained(copy), retained(kept), oldId);
  }

  // Isaiah 20:1 and 2 Kings 18:13 name separate kings. Historical evidence
  // identifies the father, so the reciprocal child link has no verse citation.
  // https://oracc.museum.upenn.edu/nimrud/peoplegodsplaces/index.html
  const sennacherib = get("sennacherib_951");
  assert(!sennacherib.father?.id);
  sennacherib.father = { id: "sargon_isa_20_1", name: "Sargon" };
  sennacherib.names = sennacherib.names.filter(name => name !== "Sargon");

  get("gideon_554").names.push("Jerubbesheth");
  // Ezra 10:18 is the high priest's family (Ezra 3:2). The ninth priestly
  // course in 1 Chronicles 24:11 has no father named there.
  const course = get("jeshuah_1764");
  assert.equal(course.father.id, "jehozadak_1318");
  delete course.father;
  course.names = ["Jeshua", "Jeshuah"];

  // Numbers 1:14 and 2:14 give two names for the father of the Gadite
  // captain. Exodus 2:16–21 describes a different family in Midian.
  const midianite = get("reuel_357");
  const eliasaph = get("eliasaph_420");
  assert.equal(eliasaph.father.id, midianite.id);
  midianite.names = midianite.names.filter(name => name !== "Deuel");
  midianite.children = midianite.children.filter(child => child.id !== eliasaph.id);
  eliasaph.father = { id: "deuel_num_1_14", name: "Deuel" };
  assert.deepEqual(eliasaph.siblings.map(r => r.id).sort(), ["hobab_428", "zipporah_358"]);
  for (const sibling of eliasaph.siblings) {
    const person = get(sibling.id);
    person.siblings = person.siblings.filter(relative => relative.id !== eliasaph.id);
  }
  eliasaph.siblings = [];

  // Genesis 22:24 calls Reumah Nahor's concubine. Restore the return
  // direction of the existing relationship in the source's partner list.
  get("reumah_145").spouses.push({ id: "nahor_104", name: "Nahor", verse: "GEN.22.24" });
  // Exodus 2:21, Genesis 46:10, Judges 16:4, 2 Kings 22:14, and the
  // existing unnamed wife/mother role in the saved Zerubbabel family.
  for (const id of ["zipporah_358", "canaanitish_woman_309", "delilah_578", "huldah_985", "wife_of_salathiel_and_pedaiah_1123"]) {
    get(id).gender = "F";
  }
  for (const [id, names] of Object.entries(changes)) {
    replaceNameReferences(get(id), names, compareReferences);
  }
  // Fail on any new evidence that would otherwise be discarded by a redirect.
  for (const [oldId, id] of GENEALOGY_ID_ALIASES) {
    const copy = get(oldId);
    const kept = get(id);
    for (const name of copy.names) assert(kept.names.includes(name), `Lost name: ${oldId} / ${name}`);
    const references = new Set(kept.verses.byName.flatMap(entry => entry.verses));
    for (const entry of copy.verses.byName) {
      for (const ref of entry.verses) {
        if (oldId === "judas_iscariot_2848" && ref === "LUK.47.48") continue;
        assert(references.has(ref), `Lost reference: ${oldId} / ${ref}`);
      }
    }
  }
  const people = source.filter(person => !GENEALOGY_ID_ALIASES.has(person.id));
  validateFamilyTree(people);
  return people;
}

export function validateFamilyTree(people) {
  const byId = new Map(people.map(p => [p.id, p]));
  assert.equal(byId.size, people.length);
  const checked = new Set();
  const path = new Set();
  function visit(person) {
    if (checked.has(person.id)) return;
    assert(!path.has(person.id), `Ancestry cycle at ${person.id}`);
    path.add(person.id);
    for (const [role, gender] of [["father", "M"], ["mother", "F"]]) {
      const id = person[role]?.id;
      if (!id) continue;
      const parent = byId.get(id);
      assert(parent?.gender === gender && parent.children?.some(child => child.id === person.id),
        `Invalid ${role} link: ${person.id} -> ${id}`);
      visit(parent);
    }
    path.delete(person.id);
    checked.add(person.id);
  }
  for (const person of people) {
    visit(person);
    for (const key of lists) {
      const seen = new Set();
      for (const { id } of person[key] ?? []) {
        const relative = byId.get(id);
        const back = key === "children"
          ? [relative?.father, relative?.mother]
          : relative?.[key];
        assert(id !== person.id && !seen.has(id) && back?.some(r => r?.id === person.id),
          `Invalid ${key} link: ${person.id} -> ${id}`);
        seen.add(id);
      }
    }
  }
}
