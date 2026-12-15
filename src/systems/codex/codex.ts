// The field journal's persistent entries. Entries are ids; the text lives in content.
import type { CodexCategory, CodexDefs } from './types.js';

/** Returns true when the entry was new. */
export function addEntry(codex: string[], defs: CodexDefs, id: string): boolean {
  if (!defs[id] || codex.includes(id)) return false;
  codex.push(id);
  return true;
}

export function entriesByCategory(codex: string[], defs: CodexDefs): Map<CodexCategory, string[]> {
  const out = new Map<CodexCategory, string[]>();
  for (const id of codex) {
    const d = defs[id];
    if (!d) continue;
    const list = out.get(d.category) ?? [];
    list.push(id);
    out.set(d.category, list);
  }
  return out;
}
