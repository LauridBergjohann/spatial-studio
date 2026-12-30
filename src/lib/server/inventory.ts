import type { Fields } from '../content.ts';
import { requireValue } from './records.ts';

export function csvRows(s: string) {
  const rows: string[][] = [];
  let field = '',
    row: string[] = [],
    quoted = false,
    closed = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += c;
    } else if (c === ',' || c === '\n' || c === '\r') {
      row.push(field);
      field = '';
      closed = false;
      if (c !== ',') {
        rows.push(row);
        row = [];
        if (c === '\r' && s[i + 1] === '\n') i++;
      }
    } else if (c === '"' && !field && !closed) quoted = true;
    else {
      requireValue(!closed && c !== '"', 'CSV · Anführungszeichen in Zeile ' + (rows.length + 1));
      field += c;
    }
  }
  requireValue(!quoted, 'CSV · offenes Feld');
  if (row.length || field || closed) rows.push([...row, field]);
  return rows;
}
const triplet = (n: string, c: string, q: string | number, at: string) => {
  requireValue(
    typeof n === 'string' &&
      /^[\w.-]+$/.test(n) &&
      typeof c === 'string' &&
      /^\d+$/.test(c) &&
      /^[1-9]\d*$/.test(String(q)) &&
      Number.isSafeInteger(+q),
    at + ' · Kennung, Farbe oder Menge'
  );
  return JSON.stringify([n, c, +q]);
};
export function exportsFor(csv: string, xml: string) {
  const [header, ...data] = csvRows(csv);
  requireValue(
    header?.join(',') ===
      'BLItemNo,ElementId,LdrawId,PartName,BLColorId,LDrawColorId,ColorName,ColorCategory,Qty,Weight',
    'CSV · Kopfzeile'
  );
  const ix = data.findIndex((r) => r[0] === 'Total qty' && r[1] === 'Total Weight');
  requireValue(
    ix > 0 &&
      data[ix - 1].every((v) => !v) &&
      data[ix + 1]?.length === 2 &&
      data.slice(ix + 2).every((r) => r.every((v) => !v)),
    'CSV · Summenfuß'
  );
  const parts = data.slice(0, ix - 1);
  const a = parts.map((r, i) => {
    requireValue(r.length === 10, 'CSV · Spalten in Zeile ' + (i + 2));
    return triplet(r[0], r[4], r[8], 'CSV · Zeile ' + (i + 2));
  });
  requireValue(
    parts.reduce((n, r) => n + Number(r[8]), 0) === Number(data[ix + 1][0]),
    'CSV · Summenmenge'
  );
  // Closed subset: no entities, DTD, attributes, processing instructions or external resolution.
  const root = /^<INVENTORY>([\s\S]*)<\/INVENTORY>$/.exec(xml.trim());
  requireValue(root, 'XML · INVENTORY');
  const item =
    /\s*<ITEM>\s*<ITEMTYPE>P<\/ITEMTYPE>\s*<ITEMID>([\w.-]+)<\/ITEMID>\s*<COLOR>(\d+)<\/COLOR>\s*<MINQTY>(\d+)<\/MINQTY>\s*<\/ITEM>/y;
  const b: string[] = [],
    s = root[1].trimEnd();
  while (item.lastIndex < s.length) {
    const at = 'XML · Eintrag ' + (b.length + 1),
      t = item.exec(s);
    requireValue(t, at + ' · Format');
    b.push(triplet(t[1], t[2], t[3], at));
  }
  return { csv: a, xml: b, parts };
}
export function inventory(i: Fields, csv: string, xml: string, bind: Fields) {
  const d = i.definition,
    p = i.provenance,
    rows: Fields[] = i.rows;
  requireValue(
    i.id === bind.id &&
      i.anchor === 'parts-list' &&
      d?.frameRevision === bind.frame &&
      d.geometry?.sha256 === bind.targets &&
      p?.lowSha256 === bind.low &&
      p.highSha256 === bind.high,
    'Inspektion · Geometrieversion oder Herkunft'
  );
  requireValue(
    Array.isArray(rows) &&
      rows.length > 0 &&
      Array.isArray(d.items) &&
      Array.isArray(d.assemblySteps) &&
      Array.isArray(d.targets) &&
      Array.isArray(p.instances),
    'Inspektion · Struktur'
  );
  requireValue(d.assemblySteps.length === bind.steps && bind.steps > 0, 'Inspektion · Baufolge');
  const owners = new Map<string, string>(),
    steps = new Map<string, number>(),
    ids = new Set<string>();
  const counts = rows.map((r, k) => {
    const at = 'Inventar · Zeile ' + (k + 1);
    requireValue(
      typeof r.id === 'string' &&
        !ids.has(r.id) &&
        !!r.label &&
        Number.isInteger(r.quantity) &&
        r.quantity > 0 &&
        Array.isArray(r.targetIds) &&
        r.quantity === r.targetIds.length,
      at + ' · Mengen oder Position'
    );
    ids.add(r.id);
    for (const t of r.targetIds) {
      requireValue(typeof t === 'string' && !!t && !owners.has(t), at + ' · Ziel doppelt ' + t);
      owners.set(t, r.id);
    }
    return triplet(r.brickLink?.number, r.brickLink?.color, r.quantity, at);
  });
  function cover(field: string, list: Fields[], group: boolean) {
    const seen = new Set<string>(),
      positions = new Set<string>();
    list.forEach((v, k) => {
      const at = field + ' · Zeile ' + (k + 1);
      const section = group ? (Array.isArray(v) ? v : v.targetIds) : [v.id];
      requireValue(Array.isArray(section) && section.length, at + ' · leere Ziele');
      if (field === 'Position') {
        requireValue(!positions.has(v.id), at + ' · doppelte Position');
        positions.add(v.id);
      }
      for (const t of section) {
        requireValue(owners.has(t) && !seen.has(t), at + ' · Ziel fehlt oder doppelt ' + t);
        seen.add(t);
        if (field === 'Schritt') steps.set(t, k + 1);
        if (field === 'Position' || field === 'Herkunft')
          requireValue(
            owners.get(t) === (field === 'Position' ? v.id : v.itemId),
            at + ' · Zuordnung ' + t
          );
      }
    });
    requireValue(seen.size === owners.size, field + ' · Zielmenge');
  }
  cover('Position', d.items, true);
  cover('Schritt', d.assemblySteps, true);
  cover('Geometrie', d.targets, false);
  cover('Herkunft', p.instances, false);
  const exp = exportsFor(csv, xml);
  for (const role of ['csv', 'xml'] as const) {
    const remaining = new Map<string, number>();
    for (const t of counts) remaining.set(t, (remaining.get(t) ?? 0) + 1);
    exp[role].forEach((t, index) => {
      const n = remaining.get(t);
      requireValue(
        n,
        role.toUpperCase() +
          ' · Zeile ' +
          (index + (role === 'csv' ? 2 : 1)) +
          ' · abweichende Position ' +
          t
      );
      remaining.set(t, n - 1);
    });
    requireValue(
      exp[role].length === counts.length,
      role.toUpperCase() + ' · fehlende Position ' + [...remaining].find(([, n]) => n)?.[0]
    );
  }
  return { parts: owners.size, positions: rows.length, steps: d.assemblySteps.length };
}
export function inventoryRows(i: Fields) {
  const steps = new Map<string, number>();
  i.definition.assemblySteps.forEach((a: string[], k: number) => a.forEach((t) => steps.set(t, k + 1)));
  return (i.rows as Fields[]).map((r) => ({
    id: r.id,
    label: r.label,
    number: r.brickLink.number,
    color: r.brickLink.color,
    name: r.color?.name,
    quantity: r.quantity,
    steps: [...new Set(r.targetIds.map((t: string) => steps.get(t)))]
  }));
}
export function changes(a: Fields[], b: Fields[]) {
  const map = new Map(a.map((r) => [r.id, r]));
  const result: Fields[] = [];
  for (const row of b) {
    const old = map.get(row.id);
    map.delete(row.id);
    if (JSON.stringify(old) !== JSON.stringify(row))
      result.push({ action: old ? 'Geändert' : 'Neu', old, row });
  }
  for (const old of map.values()) result.push({ action: 'Entfallen', old });
  return result;
}
