// Independent regression cases for 31e4f94. Run from the Studio root with Node 24.
// No real server, database, network, .env, content, or user account required.
import type { Item } from '../src/lib/server/records.ts';
import type { Fields } from '../src/lib/content.ts';
import type { Projection } from '../src/lib/server/projection.ts';
import type { TestContext } from 'node:test';
import type { Browser, Route } from '@playwright/test';
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { chromium, expect } from '@playwright/test';
import MarkdownIt from 'markdown-it';
import { project } from '../src/lib/server/projection.ts';
import { trans, privateUrl } from '../src/lib/content.ts';
import { sectionKeys } from '../src/lib/section-keys.ts';
import { samples } from './samples.ts';
process.env.ORIGIN = 'http://127.0.0.1:5173';
const control = new MarkdownIt({ html: false, linkify: true, typographer: false });
function catalogue() {
  const slugs = trans('steine', 'brick-design');
  const sections = samples(crypto.randomUUID());
  const grid = sections.find((x) => x.type === 'grid');
  const rich = sections.find((x) => x.type === 'richText');
  assert.ok(rich && grid);
  rich.id = 'brick-design-intro';
  const item: Item = {
    version: 1,
    origin: 'synthetic',
    id: '00000000-0000-7000-8000-000000000003',
    kind: 'catalog',
    revision_id: '4',
    format: 2,
    source_key: 'brick-design',
    draft: {
      pageSpec: 1,
      sectionSpec: 1,
      basis: { id: 'brick-design', slugs, aliases: [], anchors: ['brick-design-intro'] },
      template: 'standard',
      position: { slug: slugs },
      title: trans('Projekt', 'Project'),
      description: trans('Titel', 'Title'),
      sections: [rich, grid]
    }
  };

  return { item, grid, rich, render: () => project([item], [], [], new Map()) };
}
function photo() {
  const f = '00000000-0000-4000-8000-000000000001';
  const mid = '00000000-0000-7000-8000-000000000002';
  const asset = new Map([
    [
      f,
      {
        id: f,
        name: 'test.png',
        storage_key: 'test',
        digest: '1'.repeat(64),
        mime: 'image/png',
        media_id: mid,
        width: 100,
        height: 75
      }
    ]
  ]);
  const media: Item = {
    version: 1,
    origin: 'synthetic',
    id: mid,
    kind: 'media',
    revision_id: '2',
    format: 2,
    source_key: 'image',
    draft: { fileId: f, meta: { alt: trans('V1', 'Original') } }
  };

  return { asset, media, f };
}

test('U3 · Markdown autolinks must resolve like explicit links', () => {
  const { item, rich, render } = catalogue();
  item.draft.sections = [rich];
  delete rich.blocks;
  rich.format = 'markdown';
  const url = 'https://bergjohann.com/de/steine';
  function en(body: string) {
    rich.body = body;
    const { outputs, inspected } = render();
    const out = outputs.find((x) => x.locale === 'en');
    return [
      inspected[0].read[1].edges.length,
      control.render(out!.payload.sections[0].body).match(/href="([^"]+)"/)?.[1]
    ];
  }
  const expected = [1, '/en/brick-design'];
  assert.deepEqual(en('[Normal](' + url + ')'), expected);
  const shapes = [url, '<' + url + '>'];
  assert.deepEqual(shapes.map(en), [expected, expected]);
  for (const body of shapes) assert.throws(() => en(body.replace('steine', 'unbekannt')), /unbekannt/i);
});

test('U4 · generated anchors are valid targets and reserved at every depth', () => {
  const { item, grid, rich, render } = catalogue();
  render();
  const nested = grid.blocks[0].sections[0];
  const initial = nested.id;
  nested.id = 'brick-builds';
  let collision = false;
  try {
    render();
  } catch (e) {
    if (!/Anker|brick-builds/i.test((e as Error).message)) throw e;
    collision = true;
  }
  nested.id = initial;
  const href = { type: 'internal', targetId: item.id, anchor: 'brick-builds' };
  rich.blocks[0].text = [{ type: 'link', href, text: 'Link' }];
  const problems = [];
  if (!collision) problems.push('nested duplicate accepted');
  try {
    const out = render().outputs;
    for (const row of out)
      assert.match(row.payload.sections[0].blocks[0].text[0].href, /#brick-builds$/);
  } catch (e) {
    problems.push((e as Error).message);
  }
  assert.deepEqual(problems, []);
});
test('U5 · moving an image between Grid blocks keeps inherited alt', () => {
  const { media, asset, f } = photo();
  const item: Item = {
    version: 1,
    origin: 'synthetic',
    id: '00000000-0000-7000-8000-000000000003',
    kind: 'page',
    revision_id: '4',
    format: 2,
    source_key: 'page',
    draft: {
      pageSpec: 1,
      template: 'standard',
      position: { slug: trans('seite', 'page') },
      title: trans('Titel', 'Title'),
      description: trans('Bilder', 'Pictures'),
      sections: [
        {
          title: trans('Bild', 'Picture'),
          id: 'altes-bild',
          type: 'image',
          image: { src: privateUrl(f), alt: trans() }
        }
      ]
    }
  };
  let image = item.draft.sections[0];
  const blocks = [
    {
      id: 'block-a',
      sections: [image, { id: 't1', type: 'heading', title: trans('Titel 1', 'Title 1') }]
    },
    { id: 'block-b', sections: [{ id: 't2', type: 'heading', title: trans('Titel 2', 'Title 2') }] }
  ];
  item.draft.sections = [{ id: 'g', title: trans('Raster', 'Grid'), type: 'grid', blocks }];
  sectionKeys(item.draft.sections);
  const render = (pinned?: Map<string, Fields>) =>
    project([item, media], [], [], asset, undefined, undefined, pinned).outputs.filter(
      (x) => x.item === item
    );
  const before = render(),
    pinned = new Map(
      before.map((x) => [
        'last:' + item.id + ':' + x.locale,
        { payload: x.payload, snapshot: structuredClone(item.draft) }
      ])
    );
  media.draft.meta.alt = trans('V2', 'Modified');
  item.revision_id = '5';

  const values = (rows: Projection[], b: number, i: number) =>
    rows.map((x) => x.payload.sections[0].blocks[b].sections[i].image.alt);
  const expected = ['V1', 'Original'];
  assert.deepEqual(values(before, 0, 0), expected);
  assert.deepEqual(values(render(pinned), 0, 0), expected);
  blocks[1].sections.push(blocks[0].sections.splice(0, 1)[0]);
  assert.deepEqual(values(render(pinned), 1, 1), expected);
});
test('U6 · project video selection uses the selected revision', () => {
  const { media, asset, f } = photo();
  const slugs = trans('projekt', 'project');
  const item: Item = {
    version: 1,
    origin: 'synthetic',
    id: '00000000-0000-7000-8000-000000000003',
    kind: 'catalog',
    revision_id: '4',
    format: 2,
    source_key: 'proj',
    draft: {
      pageSpec: 1,
      basis: { id: 'proj', slugs, aliases: [], anchors: ['intro'] },
      project: true,
      template: 'standard',
      position: { slug: slugs },
      title: trans('Projekt', 'Project'),
      description: trans('Titel', 'Title'),
      sections: [
        {
          title: trans('Bild', 'Picture'),
          headline: trans('Bild', 'Picture'),
          id: 'intro',
          type: 'hero',
          video: {
            provider: 'html5',
            mode: 'loop',
            controls: { play: 'Play', pause: 'Pause', open: 'Open', error: 'Error' },
            poster: privateUrl(f),
            width: 640,
            height: 360,
            src: 'https://example.test/clip.mp4',
            label: trans('Test', 'Test')
          }
        }
      ]
    }
  };
  const post: Item = {
    version: 1,
    origin: 'synthetic',
    id: '00000000-0000-7000-8000-000000000004',
    kind: 'post',
    revision_id: '5',
    format: 2,
    source_key: 'blog-hallo',
    draft: {
      id: 'blog-hallo',
      publishedAt: '2024-01-30T00:00:00Z',
      slugs: trans('blog/hallo', 'blog/hello'),
      title: trans('Hallo', 'Hello'),
      description: trans('Hallo Welt', 'Hello world'),
      tags: [],
      projectIds: ['proj'],
      teaserFrom: 'proj',
      image: { src: privateUrl(f), alt: trans('Foto', 'Photo') },
      sections: [
        {
          title: trans('Bild', 'Picture'),
          id: 'bild',
          type: 'image',
          image: { src: privateUrl(f), alt: trans('Hola', 'Hola') }
        }
      ]
    }
  };

  const run = () =>
    project([item, post, media], [], [], asset)
      .outputs.filter((x) => x.item === post)
      .map((x) => x.payload.teaserVideo.src);
  const expected = Array(2).fill('https://example.test/clip.mp4');
  item.draft.basis.hero = { src: 'old', poster: 'old', hashes: ['a'.repeat(64)] };
  assert.deepEqual(run(), expected);
  delete item.draft.basis.hero;
  assert.deepEqual(run(), expected);
  delete item.draft.sections[0].video;
  assert.throws(run, /Video/i);
});
const root = mkdtempSync(resolve('.review07-'));
let browser: Browser;
after(async () => {
  try {
    await browser?.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
const put = (file: string, text: string) => writeFileSync(join(root, file), text);
put('nav.js', 'export const beforeNavigate=()=>{},replaceState=()=>{};');
put('forms.js', 'export const deserialize=()=>{};');
put(
  'Actions.svelte',
  `<script lang="ts">
 import Entries from '../src/lib/Entries.svelte';
 let locale=$state('de'); let obj=$state(JSON.parse(localStorage.fixture??'null')??{captions:{},shared:[{label:'Test'}], actions:{de:[{label:'Mehr',href:'https://example.test/'}],en:[{label:'More',href:'https://example.test/'}]}});
</script>
<button onclick={()=>locale=locale==='de'?'en':'de'}>Sprache</button><button onclick={()=>localStorage.fixture=JSON.stringify(obj)}>Sichern</button>
<Entries {obj} lang={locale} field="captions" label="Spur" kind="caption" remember={()=>{}}>{#snippet children(row,i)}{i}{/snippet}</Entries>
<Entries {obj} lang={locale} field="shared" label="Gemeinsam" kind="action" remember={()=>{}}>{#snippet children(row,i)}{i}{/snippet}</Entries>
<Entries {obj} lang={locale} field="actions" label="Aktion" kind="action" remember={()=>{}}>{#snippet children(row,i)}{row.label}{/snippet}</Entries>
<pre>{JSON.stringify(obj)}</pre>`
);
put(
  'index.html',
  `<div id="app"></div><script type="module">
import {mount} from 'svelte';
import Website from '../src/routes/website/+page.svelte';
import Actions from './Actions.svelte';
mount(location.pathname==='/actions'?Actions:Website,{target:document.getElementById('app')});
</script>`
);
before(async () => {
  await build({
    root,
    configFile: false,
    envDir: false,
    publicDir: false,
    cacheDir: join(root, 'cache'),
    logLevel: 'error',
    resolve: {
      alias: { '$app/navigation': join(root, 'nav.js'), '$app/forms': join(root, 'forms.js') }
    },
    plugins: [svelte({ configFile: false })],
    mode: 'production'
  });
  browser = await chromium.launch();
});
const url = 'http://127.0.0.1:9591';
async function session(
  t: TestContext,
  path: string,
  onStructure: (r: Route, target: URL) => Promise<void>
) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('dialog', (d) => d.accept());
  await page.route('**/*', (r) => {
    const target = new URL(r.request().url());
    if (target.origin !== url) return r.abort();
    if (target.pathname === '/structure') return onStructure(r, target);
    if (target.pathname === path) return r.fulfill({ path: join(root, 'dist', 'index.html') });
    if (/^\/assets\/[a-zA-Z0-9._-]+$/.test(target.pathname))
      return r.fulfill({ path: join(root, 'dist', target.pathname) });
    return r.fulfill({ status: 404 });
  });
  await page.goto(url + path + '?group=ui');
  return { page, errors };
}
test('U1 · a delayed Website save must not discard new input', async (t) => {
  let version = 1;
  let draft = {
    global: 'ui',
    images: {},
    values: { 'ui.name': { de: 'Alt', en: 'Old' } },
    rules: { 'ui.name': { label: 'Name', context: 'Test', params: [] } }
  };
  const gate = Promise.withResolvers<void>();
  const { page, errors } = await session(t, '/website', async (r, target) => {
    if (r.request().method() === 'POST') {
      draft = r.request().postDataJSON().draft;
      version++;
      await gate.promise;
      return r.fulfill({ json: { version } });
    }
    if (target.searchParams.get('id')) return r.fulfill({ json: { version, draft, active: [] } });
    return r.fulfill({
      json: { generation: 2, rows: [{ id: '123', group_id: 'ui', version, live: 1 }] }
    });
  });
  const field = page.locator('textarea').first();
  await field.fill('Gespeichert');
  const pending = page.waitForRequest((r) => r.method() === 'POST');
  const save = page.getByText('Speichern', { exact: true });
  await save.click();
  await pending;
  const editable = await field.isEditable();
  try {
    if (editable) await field.fill('Weitergeschrieben');
  } finally {
    gate.resolve();
  }
  await expect(page.getByRole('status')).toContainText(/Entwurf gespeichert|Ungespeicherte Eingaben/);
  await page.waitForFunction(
    () =>
      !Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Speichern')
        ?.disabled || document.body.textContent.includes('Entwurf gespeichert')
  );
  assert.equal(draft.values['ui.name'].de, 'Gespeichert');
  if (editable) {
    assert.equal(await field.inputValue(), 'Weitergeschrieben');
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByRole('status')).toContainText('Entwurf gespeichert');
  }
  await page.reload();
  await expect(field).toHaveValue(editable ? 'Weitergeschrieben' : 'Gespeichert');
  assert.equal(draft.values['ui.name'].en, 'Old');
  assert.deepEqual(errors, []);
});
test('U2 · recreate the last DE action without changing EN', async (t) => {
  const { page, errors } = await session(t, '/actions', (r) => r.fulfill({ json: { rows: [] } }));
  const read = async () => JSON.parse((await page.locator('pre').textContent())!).actions;
  const en = (await read()).en;
  await page.getByText('Aktion entfernen').click();
  assert.equal((await read()).de?.length ?? 0, 0);
  await page.getByText('+ Aktion').click();
  const value = await read();
  assert.deepEqual(value.en, en);
  assert.deepEqual(errors, []);
  assert.equal(value.de?.length, 1);
});
test('U2 · restore localized captions, EN action and shared list after reload', async (t) => {
  const { page, errors } = await session(t, '/actions', (r) => r.abort());
  const click = (name: string) => page.getByText(name, { exact: true }).click();
  const read = async () => JSON.parse((await page.locator('pre').textContent())!);
  const de = (await read()).actions.de;
  await click('+ Spur');
  await click('Sprache');
  await click('Aktion entfernen');
  await click('+ Aktion');
  await click('+ Spur');
  await click('Spur entfernen');
  await click('Gemeinsam entfernen');
  await click('+ Gemeinsam');
  await click('Sichern');
  await page.reload();
  await click('Sprache');
  await click('+ Spur');
  const obj = await read();
  assert.deepEqual(obj.actions.de, de);
  for (const rows of [obj.actions.en, obj.captions.de, obj.captions.en, obj.shared])
    assert.equal(rows.length, 1);
  assert.deepEqual(errors, []);
});
test('U1 · failed and conflicting saves preserve local input', async (t) => {
  let status = 500;
  const { page } = await session(t, '/website', async (r, u) => {
    if (r.request().method() === 'POST')
      return r.fulfill({ status, json: { message: 'Problem ' + status } });
    if (u.searchParams.has('id'))
      return r.fulfill({
        json: {
          version: 1,
          draft: {
            global: 'ui',
            images: {},
            values: { 'ui.name': { de: 'Alt', en: 'Old' } },
            rules: { 'ui.name': { label: 'Name', context: 'Test', params: [] } }
          }
        }
      });
    return r.fulfill({ json: { generation: 1, rows: [{ id: '123', group_id: 'ui', version: 1 }] } });
  });
  const field = page.locator('textarea').first();
  await field.fill('Meins');
  for (status of [500, 409]) {
    await page.getByText('Speichern', { exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Problem ' + status);
    await expect(field).toHaveValue('Meins');
    await expect(page.getByText('Eigenen Entwurf sichern')).toBeVisible();
  }
});
