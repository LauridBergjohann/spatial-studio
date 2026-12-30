import { type Fields, privateUrl } from '../content.ts';
import { type Storage, readText } from './domain-files.ts';
import { requireValue } from './records.ts';
import { inventory } from './inventory.ts';
import { keys } from '../domain.ts';
export async function bindKit(store: Storage, root: string, b: Fields) {
  const { source, base, scene, downloads, document, docKey, assemblyView, creditsId } = b,
    geometry = base.geometry;
  const low = await store.take(root, geometry.low.url, 'low'),
    high = await store.take(root, geometry.high.url, 'high'),
    preview = await store.take(root, scene.url, 'scene');
  for (const [a, f] of [
    [geometry.low, low],
    [geometry.high, high],
    [scene, preview]
  ])
    requireValue(
      a.revision === f.digest && (!a.costs?.sha256 || a.costs.sha256 === f.digest),
      'Geometrie · ' + a.url
    );
  const inspection = await store.take(root, '/assets/inspection/' + source + '.json', 'inspection');
  const data = JSON.parse(await readText(inspection.path));
  const targets = await store.take(root, data.definition.geometry.url, 'targets');
  const pdf = await store.take(root, downloads.pdf, 'pdf'),
    csv = await store.take(root, downloads.csv, 'csv'),
    xml = await store.take(root, downloads.xml, 'xml');
  const counts = inventory(data, await readText(csv.path), await readText(xml.path), {
    id: source,
    frame: geometry.revision,
    low: low.digest,
    high: high.digest,
    targets: targets.digest,
    steps: base.modelSequence.steps
  });
  requireValue(
    pdf.spec.pages === document.count && document.href === downloads.pdf,
    'PDF · Seitenzahl oder Version'
  );
  const pages: Fields[] = [];
  for (const a of document.pages) {
    requireValue(
      a.number >= 1 && a.number <= pdf.spec.pages && !pages.some((x) => x.number === a.number),
      'Vorschauseite ' + a.number
    );
    const preview = await store.take(root, a.src, 'photo', pdf, a.number);
    requireValue(
      preview.width === a.width && preview.height === a.height,
      'Vorschau · Maße ' + a.number
    );
    pages.push({ ...a, src: privateUrl(preview.pair.fileId) });
  }
  const { id, title, anchor, view, rows, definition } = data;
  const runtime = await store.take(
    root,
    'runtime.json',
    'runtime',
    inspection,
    undefined,
    Buffer.from(JSON.stringify({ id, title, anchor, view, rows, definition }))
  );
  return {
    source,
    base,
    assemblyView,
    scene,
    creditsId,
    docKey,
    documentTitle: document.title,
    pageCount: document.count,
    pages: keys(pages),
    files: {
      low: low.pair,
      high: high.pair,
      scene: preview.pair,
      targets: targets.pair,
      inspection: inspection.pair,
      runtime: runtime.pair,
      pdf: pdf.pair,
      csv: csv.pair,
      xml: xml.pair
    },
    ...counts
  };
}
