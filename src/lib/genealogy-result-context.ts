import { GENEALOGY_OCCURRENCES } from "./genealogy-occurrences.ts";
import type { GenealogyPerson, GenealogyRelation } from "@/types/reader";

const listedNamesakes = GENEALOGY_OCCURRENCES.filter(row => row.labelPosition).map(row => row.ids);

function relationNames(relations: GenealogyRelation[] = []) {
  return relations.map(relation => relation.name).filter(Boolean).slice(0, 2).join(", ");
}

export function genealogyPersonContext(person: GenealogyPerson) {
  const parts: string[] = [];
  if (person.father?.name) parts.push(`Father: ${person.father.name}`);
  if (person.mother?.name) parts.push(`Mother: ${person.mother.name}`);
  if (parts.length < 2) {
    const spouses = relationNames(person.spouses);
    const children = relationNames(person.children);
    const siblings = relationNames(person.siblings);
    if (spouses) parts.push(`Spouse: ${spouses}`);
    else if (children) parts.push(`Children: ${children}`);
    else if (siblings) parts.push(`Siblings: ${siblings}`);
  }
  if (parts.length === 0) parts.push("Family not recorded");
  const firstReference = person.verses?.first ?? person.verses?.byName?.[0]?.verses[0];
  if (firstReference) {
    parts.push(`Name reference: ${firstReference.replace(/^([^.]+)\.(\d+)\.(\d+)$/, "$1 $2:$3")}`);
  }
  const group = listedNamesakes.find(ids => ids.includes(person.id));
  if (group) parts.push(`Listed ${group.indexOf(person.id) + 1} of ${group.length} in this verse`);
  return parts.join(" · ");
}
