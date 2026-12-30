import { catalogue, createSection, seed } from '../src/lib/catalogue.ts';
import { trans, privateUrl } from '../src/lib/content.ts';
import { sectionKeys } from '../src/lib/section-keys.ts';
export function samples(id: string) {
  const src = privateUrl(id),
    t = trans('Beispiel', 'Example'),
    movie = 'https://media.example.org/sample.mp4';
  const image = { src, alt: t, width: 320, height: 200 },
    video = { provider: 'html5', src: movie, poster: src, label: t };
  return Object.keys(catalogue).map((type) => {
    const s = createSection(type);
    const fill = (o: any) => {
      if (o && typeof o === 'object')
        for (const [k, v] of Object.entries(o)) {
          if (v === '') o[k] = k === 'src' || k === 'poster' ? src : k === 'en' ? t.en : t.de;
          else fill(v);
        }
    };
    fill(s);
    if (type === 'code')
      Object.assign(s, {
        code: '  <p>Ü</p>\n\t  x => 5\n',
        lineNumbers: true,
        wrap: true,
        highlightLines: [1]
      });
    if (type === 'video') s.video = video;
    if (type === 'videoChapters') s.video.src = movie;
    if (type === 'grid') s.blocks[0].sections.push(createSection('heading'));
    if (type === 'mediaGrid')
      s.items = [
        { kind: 'image', image },
        { kind: 'video', video },
        { kind: 'document', document: { label: t, pages: [{ src, width: 320, height: 200 }] } }
      ].map((media) => ({ ...seed('entry'), headline: t, media }));
    if (type === 'carousel') {
      s.list.push({ ...seed('card'), title: t });
      s.initialItemKey = s.list[0].itemKey;
      s.list.reverse();
    }
    sectionKeys([s]);
    return s;
  });
}
