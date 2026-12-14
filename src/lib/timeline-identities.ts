import { canonicalGenealogyId } from "./genealogy-identities.ts";

/** Saved selections and chapter/anchor IDs from before catalog consolidation. */
export const TIMELINE_ID_ALIASES: Readonly<Record<string, string>> = {
  "royal-saul": "saul_618",
  "royal-solomon": "solomon_677",
  "royal-rehoboam": "rehoboam_847",
  "royal-hezekiah": "hezekiah_944",
  "royal-josiah": "josiah_849",
};

export function canonicalTimelineId(id: string) {
  if (id.startsWith("undated-")) {
    return "undated-" + canonicalGenealogyId(id.slice("undated-".length));
  }
  return TIMELINE_ID_ALIASES[id] ?? canonicalGenealogyId(id);
}

export { canonicalGenealogyId as canonicalTimelinePersonId };
