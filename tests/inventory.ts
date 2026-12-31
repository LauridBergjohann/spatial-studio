import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportsFor, inventory, inventoryRows, changes } from '../src/lib/server/inventory.ts';
const csv =
  'BLItemNo,ElementId,LdrawId,PartName,BLColorId,LDrawColorId,ColorName,ColorCategory,Qty,Weight\r\n01b,1,a,"One, ""two""",01,1,Red,Plain,2,4\r\n,,,,,,,,,\r\nTotal qty,Total Weight,,,,,,,,\r\n2,8\r\n,,,,,,,,';
const xml =
  '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>01b</ITEMID><COLOR>01</COLOR><MINQTY>2</MINQTY></ITEM></INVENTORY>';
const bind = { id: 'thing', targets: 't', steps: 2, frame: 'f', low: 'l', high: 'h' };
function mock() {
  const targetIds = ['a', 'b'],
    id = 'thing-1';
  return {
    id: bind.id,
    anchor: 'parts-list',
    rows: [{ id, quantity: 2, label: 'Tile', brickLink: { number: '01b', color: '01' }, targetIds }],
    provenance: {
      lowSha256: 'l',
      highSha256: 'h',
      instances: targetIds.map((x) => ({ id: x, itemId: id }))
    },
    definition: {
      items: [{ id, targetIds: [...targetIds] }],
      assemblySteps: [['a'], ['b']],
      targets: targetIds.map((id) => ({ id })),
      frameRevision: 'f',
      geometry: { sha256: 't' }
    }
  };
}
test('lossless CSV and separate totals, string IDs, exact coverage and differences', () => {
  const d = mock();
  assert.equal(exportsFor(csv, xml).parts[0][3], 'One, "two"');
  assert.deepEqual(inventory(d, csv, xml, bind), { parts: 2, steps: 2, positions: 1 });
  const rows = inventoryRows(d);
  assert.deepEqual(rows[0].steps, [1, 2]);
  assert.equal(rows[0].number, '01b');
  assert.deepEqual(changes(rows, rows), []);
  assert.deepEqual(
    changes([...rows, { id: 'x' }], [{ ...rows[0], quantity: 3 }, { id: 'y' }]).map((x) => x.action),
    ['Geändert', 'Neu', 'Entfallen']
  );
});
test('reject mixed geometry, duplicate, orphan, invalid counts, XML entities and stale exports', () => {
  const d = mock();
  assert.throws(() => inventory(d, csv, xml, { ...bind, low: 'wrong' }), /Geometrie/);
  assert.throws(() => inventory(d, csv.replace('01b', '01a'), xml, bind), /CSV/);
  assert.throws(() => inventory(d, csv, xml.replace('01b', '01a'), bind), /XML/);
  assert.throws(() => inventory(d, csv, '<!DOCTYPE ITEM>' + xml, bind), /XML/);
  assert.throws(() => inventory(d, csv, xml.replace('01b', '&part;'), bind), /XML/);
  assert.throws(() => inventory(d, csv.replace('2,8', '3,8'), xml, bind), /Summen/);
  d.definition.targets[1].id = 'a';
  assert.throws(() => inventory(d, csv, xml, bind), /Geometrie.*doppelt/);
  d.definition.targets[1].id = 'b';
  d.rows[0].targetIds[1] = 'a';
  assert.throws(() => inventory(d, csv, xml, bind), /Ziel doppelt/);
  d.rows[0].targetIds[1] = 'b';
  d.definition.assemblySteps[1][0] = 'a';
  assert.throws(() => inventory(d, csv, xml, bind), /Schritt/);
  d.definition.assemblySteps[1][0] = 'b';
  d.definition.items[0].targetIds.pop();
  assert.throws(() => inventory(d, csv, xml, bind), /Zielmenge/);
  d.rows[0].quantity = 0;
  assert.throws(() => inventory(d, csv, xml, bind), /Mengen/);
});
