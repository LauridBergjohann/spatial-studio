import type { Fields } from './content.ts';

// These keys never serve as public anchors. Old snapshots may only have anchors.
export function sectionKeys(rows: Fields[], renew = false) {
  const keys = new Set<string>();
  function visit(o: any) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) {
      for (const row of o) {
        if (
          row &&
          typeof row === 'object' &&
          !Array.isArray(row) &&
          (row.id || row.type || row.src || row.media || row.href || row.start !== undefined) &&
          !['internal', 'text', 'link', 'break', 'strong', 'emphasis', 'code-inline'].includes(row.type)
        ) {
          if (renew || typeof row._key !== 'string' || keys.has(row._key))
            row._key = crypto.randomUUID();
          keys.add(row._key);
        }
        visit(row);
      }
    } else for (const v of Object.values(o)) visit(v);
  }
  visit(rows);
}
export function predecessor(row: Fields, prior: Fields[], offset: number) {
  const same = prior.findIndex((x) => row._key && x?._key === row._key);
  if (same >= 0) return same;
  if (!row.id) return prior[offset]?._key ? -1 : offset;
  const ids = new Set([row.id, ...(Array.isArray(row.aliases) ? row.aliases : [])]);
  const matches = prior
    .map((x, i) => (x?.id && ids.has(x.id) && (!x._key || !row._key) ? i : -1))
    .filter((i) => i >= 0);
  return matches.length === 1 ? matches[0] : -1;
}
