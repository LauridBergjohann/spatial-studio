import { z } from 'zod';
import { locales, localize, privateUrl, type Fields } from '../content.ts';
import { requireValue, uuid, type Client } from './records.ts';
import { transaction } from './db.ts';
const input = z.strictObject({
  action: z.literal('video'),
  src: z.string().url().max(2048),
  provider: z.enum(['html5', 'youtube']),
  id: uuid.optional(),
  version: z.int().positive().optional()
});
function valid(src: string, provider: string) {
  const u = URL.parse(src);
  return (
    u &&
    u.protocol === 'https:' &&
    !u.username &&
    !u.password &&
    (provider === 'youtube'
      ? /^(www\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(u.hostname)
      : provider === 'html5')
  );
}
// Natural, immutable version key: provider + exact address (including query).
// Existing sealed snapshots refer to this key without a rewrite.
export function addVideo(v: unknown) {
  const { id, version, src, provider } = input.parse(v);
  return transaction(async (c) => {
    requireValue(valid(src, provider), 'Adresse prüfen');
    await c.query('LOCK TABLE video_sources IN SHARE ROW EXCLUSIVE MODE');
    if (id) {
      const last = (
        await c.query('SELECT * FROM video_sources WHERE id=$1 ORDER BY version DESC LIMIT 1', [id])
      ).rows[0];
      requireValue(
        last && last.provider === provider && last.version === version,
        'Versionskonflikt · Quellen neu laden'
      );
    }
    const r = await c.query(
      'INSERT INTO video_sources(id,version,provider,src) VALUES(coalesce($1,uuidv7()),$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
      [id, id ? version! + 1 : 1, provider, src]
    );
    requireValue(r.rowCount, 'Adresse bereits erfasst');
    return r.rows[0];
  });
}
type Usage = {
  label: string;
  href: string;
  poster?: string;
  language: string;
  captions: boolean;
  role: string;
};
export type Film = { id: string; version: number; provider: string; src: string; uses: Usage[] };
function sources(docs: Fields[]) {
  const uses = new Map<string, Usage[]>();
  for (const lang of locales)
    for (const d of docs) {
      const href =
        d.kind === 'post'
          ? '/editor/' + d.source_key
          : d.kind === 'resource'
            ? '/medien/freigaben'
            : '/seiten?id=' + d.id;
      const page = localize(d.draft, lang);
      function visit(x: Fields, role: string) {
        if (!x || typeof x !== 'object') return;
        if (
          typeof x.src === 'string' &&
          (x.src.startsWith('/private/') || valid(x.src, x.provider ?? 'html5'))
        ) {
          const k = JSON.stringify([x.provider ?? 'html5', x.src]);
          const links = uses.get(k) ?? [];
          const poster = typeof x.poster === 'string' ? x.poster : x.poster?.src;
          links.push({
            href,
            language: lang,
            label: d.source_key + ' · V' + d.version,
            role,
            poster: poster?.startsWith('/private/') ? poster : undefined,
            captions: !!(x.captions || x.tracks?.length)
          });
          uses.set(k, links);
          if (role === 'hero')
            for (const dep of docs.filter(
              (r) => r.draft.teaserFrom === d.source_key || r.draft.teaserFrom === d.id
            ))
              links.push({
                ...links.at(-1)!,
                label: dep.source_key + ' · V' + dep.version,
                href: '/editor/' + dep.source_key,
                role: 'Blogteaser'
              });
        }
      }
      function scan(x: Fields) {
        if (!x || typeof x !== 'object') return;
        if (x.video) visit(x.video, x.type ?? x.kind ?? 'video');
        for (const [k, v] of Object.entries(x))
          if (!['basis', '_alternatives', 'video'].includes(k)) scan(v);
      }
      scan(page.sections);
      if (page.coverVideo && d.kind === 'post') visit(page.coverVideo, 'Titelvideo');
      if (page.profile === 'external' || page.profile === 'video')
        visit(
          { src: page.url ?? privateUrl(page.files.video), poster: privateUrl(page.files.poster) },
          'Ressource'
        );
    }
  return uses;
}
export async function registerVideos(c: Client, docs: Fields[]) {
  if (!(await c.query("SELECT to_regclass('video_sources') t")).rows[0].t) return;
  for (const k of sources(docs).keys()) {
    const [provider, src] = JSON.parse(k);
    if (!src.startsWith('/private/'))
      await c.query('INSERT INTO video_sources(provider,src) VALUES($1,$2) ON CONFLICT DO NOTHING', [
        provider,
        src
      ]);
  }
}
export async function films(c: Client) {
  const docs = (
    await c.query(
      "SELECT id,source_key,kind,draft,version FROM content_items WHERE kind IN ('catalog','post','page','resource') ORDER BY id"
    )
  ).rows;
  const refs = sources(docs),
    rows: Film[] = (await c.query('SELECT * FROM video_sources ORDER BY id,version DESC')).rows;
  for (const r of rows) r.uses = refs.get(JSON.stringify([r.provider, r.src])) ?? [];
  const local: Film[] = [];
  for (const [key, uses] of refs) {
    const [provider, src] = JSON.parse(key);
    if (src.startsWith('/private/')) local.push({ id: src.slice(9), version: 1, provider, src, uses });
  }
  if (local.length) {
    const media = (
      await c.query('SELECT id,media_id FROM assets WHERE id=ANY($1)', [local.map((f) => f.id)])
    ).rows;
    for (const f of local) f.id = media.find((r) => r.id === f.id)?.media_id ?? f.id;
  }
  return { external: rows, local };
}
