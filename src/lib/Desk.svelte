<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { type Fields, type Locale, locales, status, trans } from './content.ts';
  import { sectionOf, move } from './editor.ts';
  import { slugFor, href } from './routes.ts';
  import { slots, slotError } from './slots.ts';
  import Field from './Field.svelte';
  import { Sections } from '@page-sections/svelte';
  import '@page-sections/svelte/styles.css';
  import { preview, label } from './editor.ts';
  import Picker from './Picker.svelte';
  import Outline from './Outline.svelte';
  import History from './History.svelte';
  import { copySection, editAnchor, recover } from './document.ts';
  import SectionForm from './SectionForm.svelte';
  import { reflect } from './selection.js';
  let mounted = $state(false),
    menuKey = $state('');
  $effect(() => {
    if (mounted && id)
      reflect({
        id,
        lang,
        tab,
        section: menus ? undefined : selected,
        entry: menus ? menuKey : undefined
      });
  });
  let historyControl = $state<History>();
  let outline = $state(false),
    adding = $state(false),
    selected = $state(''),
    insertIndex = $state(-1),
    quick = $state(false);
  async function focusSection(key: string, nested?: string) {
    selected = key;
    tab = 'Inhalt';
    await tick();
    const node = document.getElementById('section-' + key);
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: 'nearest' });
    if (nested) document.getElementById('child-' + nested)?.click();
  }
  function checkpoint() {
    historyControl?.remember();
  }
  function insert(type: string) {
    checkpoint();
    const row = sectionOf(type, []);
    d.sections.splice(insertIndex < 0 ? d.sections.length : insertIndex, 0, row);
    insertIndex = -1;
    quick = false;
    void focusSection(row.id);
  }
  function openPicker(i = -1) {
    insertIndex = i;
    adding = true;
  }
  function reorder(i: number, delta: number) {
    checkpoint();
    const row = d.sections[i];
    move(d.sections, i, i + delta);
    void focusSection(row.id);
  }
  import Nav from './Nav.svelte';
  import PanelMenu from './PanelMenu.svelte';
  import Incoming from './Incoming.svelte';
  import Review from './Review.svelte';
  import Plus from '@lucide/svelte/icons/plus';
  import Files from '@lucide/svelte/icons/files';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import FileText from '@lucide/svelte/icons/file-text';
  import Search from '@lucide/svelte/icons/search';
  import { request } from './structure.ts';
  import './desk.css';
  let { menus = false }: { menus?: boolean } = $props();
  let list = $state<Fields>({ rows: [] }),
    rows: Fields[] = $derived(list.rows),
    detail = $state<Fields>({}),
    d = $derived(detail.draft),
    id = $state(''),
    current = $derived(rows.find((x) => x.id === id)),
    lang = $state<Locale>('de');
  let tab = $state('Baum'),
    search = $state(''),
    filter = $state('Alle'),
    warning = $state(''),
    hint = $state(''),
    busy = $state(false),
    uploading = $state(false),
    initial = $state(''),
    recalculate = $state(false),
    drag = $state(''),
    review = $state(false),
    release = $state('');
  let dirty = $derived(!!d && (recalculate || JSON.stringify(d) !== initial));
  const message = 'Ungespeicherte Eingaben verwerfen?';
  beforeNavigate((n) => {
    if (dirty && (n.willUnload || !confirm(message))) n.cancel();
  });
  let pages = $derived(rows.filter((x) => x.template)),
    lookup = $derived(new Map(rows.map((x) => [x.id, x])));
  const name = (x: Fields) =>
    x.area ? (x.area === 'main' ? 'Hauptmenü' : 'Footer') : x.title?.[lang] || 'Ohne Titel';
  const stateOf = (x: Fields) => (x.archived_at ? 'Archiviert' : status(x.version, x.live));
  const category = (x: Fields) =>
    (({ existing: 'Spezialvorlage', model: 'Katalog', standard: 'Standardseite' }) as Fields)[
      x.template
    ] ?? (x.area ? 'Navigation' : 'Blog');
  let tree = $derived.by(() => {
    if (menus) return rows.filter((x) => x.area);
    const map = new Map<string | undefined, Fields[]>(),
      out: Fields[] = [];
    for (const x of [...pages].sort((a, b) => a.rank - b.rank)) {
      const group = map.get(x.parent) ?? [];
      group.push(x);
      map.set(x.parent, group);
    }
    function add(parent?: string, depth = 0) {
      for (const x of map.get(parent) ?? []) {
        out.push({ ...x, depth });
        add(x.id, depth + 1);
      }
    }
    add();
    return out;
  });
  let filtered = $derived(
    tree.filter(
      (x) =>
        (filter === 'Archiviert'
          ? x.archived_at
          : !x.archived_at &&
            (filter === 'Alle' || filter === stateOf(x) || (filter === 'Probleme' && x.problem))) &&
        [x.source_key, x.title?.de, x.title?.en, x.path?.de, x.path?.en, name(x)]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase())
    )
  );
  async function run(fn: () => Promise<void>) {
    if (busy || uploading) return;
    warning = '';
    hint = '';
    busy = true;
    try {
      await fn();
    } catch (err) {
      warning = (err as Error).message;
    } finally {
      busy = false;
    }
  }
  async function select(next: string) {
    const x = await request('?id=' + next);
    if (x.version !== lookup.get(next)?.version) throw Error('Version geändert. Bitte neu laden.');
    if (next !== id) {
      outline = false;
      selected = '';
      menuKey = '';
      quick = false;
    }
    id = next;
    detail = x;
    const rows = x.draft?.sections ?? [];
    if (!rows.some((s: Fields) => s.id === selected)) selected = rows[0]?.id ?? '';
    initial = JSON.stringify(x.draft);
    recalculate = false;
  }
  async function load(key?: string) {
    const next = await request('');
    list = next;
    await tick();
    const x =
      tree.find((x) => x.id === key) ??
      tree.find((x) => (menus ? x.area === 'main' : x.template === 'standard')) ??
      tree[0];
    if (x) await select(x.id);
  }
  onMount(() => {
    lang = page.url.searchParams.get('lang') === 'en' ? 'en' : 'de';
    run(async () => {
      const p = new URLSearchParams(location.search);
      await load(p.get('id') ?? '');
      if (p.has('id')) tab = 'Inhalt';
      await tick();
      const field = p.get('field')?.split('/') ?? [];
      if (field[1] === 'items') {
        const root = d.items[Number(field[2])];
        const entry = field[3] === 'children' ? root?.children?.[Number(field[4])] : root;
        const node = document.getElementById('entry-' + entry?.id);
        if (node instanceof HTMLDetailsElement) {
          node.open = true;
          node.scrollIntoView({ block: 'center' });
        }
      } else if (p.get('section') && d.sections?.some((s: Fields) => s.id === p.get('section'))) {
        await focusSection(p.get('section')!);
        const node = document.getElementById('section-' + p.get('section'));
        node?.scrollIntoView({ block: 'center' });
        if (field[3] === 'blocks')
          node
            ?.querySelectorAll<HTMLElement>('.block')
            [Number(field[4])]?.querySelector<HTMLElement>('textarea,button')
            ?.focus();
      }
      if (menus && p.has('entry')) {
        const node = document.getElementById('entry-' + p.get('entry'));
        if (node instanceof HTMLDetailsElement) {
          for (let n: HTMLElement | null = node; n; n = n.parentElement)
            if (n instanceof HTMLDetailsElement) n.open = true;
          menuKey = p.get('entry')!;
        }
      }
      if (['Baum', 'Inhalt', 'Details'].includes(p.get('tab') ?? '')) tab = p.get('tab')!;
      mounted = true;
    });
  });
  function choose(next: string) {
    if (next === id) {
      tab = 'Inhalt';
      return;
    }
    if (!dirty || confirm(message))
      run(async () => {
        await select(next);
        tab = 'Inhalt';
      });
  }
  async function send(action: string, values: Fields = {}) {
    const original = d,
      snapshot = action === 'save' ? JSON.stringify(original) : '';
    const x = await request('', {
      action,
      id,
      version: detail.version,
      generation: list.generation,
      ...values
    });
    const section = action === 'save' && !menus ? selected : undefined;
    await load(x.id ?? id);
    if (snapshot && JSON.stringify(original) !== snapshot) {
      detail.draft = original;
      hint = 'Stand gespeichert · weitere Eingaben noch offen';
      return;
    }
    if (section && d.sections?.some((s: Fields) => s.id === section)) await focusSection(section);
    hint = action === 'save' ? 'Entwurf gespeichert' : 'Struktur aktualisiert';
    if (action === 'create' || action === 'duplicate') tab = 'Details';
  }
  function command(action: string, values: Fields = {}) {
    run(() => send(action, values));
  }
  function order(x: Fields, y?: Fields) {
    if (!y || x.parent !== y.parent || x.id === y.id || dirty || !x.parent) return;
    const path = tree.filter((t) => t.parent === x.parent && !t.archived_at);
    move(
      path,
      path.findIndex((t) => x.id === t.id),
      path.findIndex((t) => y.id === t.id)
    );
    command('sort', {
      id: x.id,
      version: x.version,
      order: path.map(({ id, version }) => ({ id, version }))
    });
  }
  let siblings = $derived(tree.filter((x) => x.parent === current?.parent && !x.archived_at)),
    at = $derived(siblings.findIndex((x) => x.id === id));
  function segment(l: Locale) {
    return d.slugMode?.[l] === 'auto' && !current?.share ? slugFor(d.title[l]) : d.position.slug[l];
  }
  function manual(s: string) {
    d.position.slug[lang] = s;
    d.slugMode = { ...trans('manual', 'manual'), ...d.slugMode, [lang]: 'manual' };
  }
  let pos = $derived(d?.position),
    locked = $derived(busy || uploading || dirty),
    standard = $derived(d?.template === 'standard');
</script>

<svelte:head><title>{menus ? 'Navigation' : 'Seiten'} · Spatial Studio</title></svelte:head>
<header class="topbar">
  <a href="/" class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</a><Nav
    area={menus ? 'menus' : 'pages'}
  />
  <div class="inline">
    <button class="ghost" onclick={() => (review = true)} disabled={locked || !current}>
      Freigaben
    </button>
  </div>
</header>
<div class="desk" inert={busy} aria-busy={busy}>
  <div class="switches">
    {#each ['Baum', 'Inhalt', 'Details'] as t}<button
        class={{ primary: tab === t }}
        onclick={() => (tab = t)}
      >
        {t}
      </button>{/each}
  </div>
  {#if warning}<div class="notice" role="alert">
      {warning}{#if dirty}<button onclick={() => recover(d, id)}>Eigenen Entwurf sichern</button><button
          onclick={() => {
            if (confirm(message)) location.reload();
          }}
        >
          Aktuellen Stand laden
        </button>{/if}
    </div>{/if}
  <aside class={{ front: tab === 'Baum' }}>
    <div class="between">
      <h2>{menus ? 'Navigation' : 'Seiten'}</h2>
      <div class="segment">
        {#each locales as l}<button
            aria-pressed={lang === l}
            class={{ primary: lang === l }}
            onclick={() => (lang = l)}
          >
            {l.toUpperCase()}
          </button>{/each}
      </div>
    </div>
    {#if standard}<div class="row">
        <button aria-pressed={!outline} onclick={() => (outline = false)}>Seitenbaum</button><button
          aria-pressed={outline}
          onclick={() => (outline = true)}
        >
          Gliederung
        </button>
      </div>{/if}
    {#if outline && standard}
      <Outline rows={d.sections} {selected} {lang} choose={focusSection} />
      <button onclick={() => openPicker()}>Section hinzufügen</button>
    {:else}
      <div class="find">
        <Search size={16} /><input
          aria-label="Baum durchsuchen"
          placeholder="Suchen …"
          bind:value={search}
        />
      </div>
      {#if !menus}<select aria-label="Status" bind:value={filter}>
          {#each ['Alle', 'Veröffentlicht', 'Unveröffentlichte Änderungen', 'Entwurf', 'Probleme', 'Archiviert'] as t}<option>
              {t}
            </option>{/each}
        </select>{/if}
      <div class="nodes">
        {#each filtered as x (x.id)}
          <button
            class="node"
            draggable={!locked && !menus && !!x.parent}
            ondragstart={() => (drag = x.id)}
            ondragover={(e) => e.preventDefault()}
            ondrop={(e) => {
              e.preventDefault();
              if (lookup.has(drag)) order(lookup.get(drag)!, x);
              drag = '';
            }}
            style:padding-left={8 + Math.min(x.depth ?? 0, 7) * 13 + 'px'}
            aria-current={x.id === id ? 'page' : undefined}
            onclick={() => choose(x.id)}
            title={category(x) + ' · ' + stateOf(x)}
          >
            {#if x.template === 'standard'}<FileText size={15} />{:else}<ChevronRight size={15} />{/if}
            <span>{name(x)}</span>{#if x.problem}<b>!</b>{:else if x.version !== x.live}<i class="dot"
              ></i>{/if}
          </button>
        {/each}
      </div>
      {#if !menus}<small>• Entwurf &nbsp; · &nbsp; ! Prüfen</small>
        <button
          disabled={locked}
          onclick={() => command('create', { parent: pages.find((x) => x.home)?.id })}
        >
          <Plus size={16} />Neue Seite
        </button>{/if}
    {/if}
  </aside>
  {#if current && d}
    <main class={{ front: tab === 'Inhalt' }}>
      {#if current.family === 'model'}<a
          class="button primary"
          href={'/sammlungen?id=' + current.id + '&lang=' + lang}
        >
          Modell unter Sammlungen bearbeiten →
        </a>{/if}
      <div class="bar">
        <div>
          <small>{category(current)} · {lang.toUpperCase()} · v{detail.version}</small>
          <h1>{menus ? name(current) : d.title[lang] || 'Ohne Titel'}</h1>
        </div>
        <div class="row">
          <button
            disabled={busy || uploading || !dirty}
            onclick={() => command('save', { draft: d, recalculate })}
          >
            Speichern
          </button>
          <button
            class="primary"
            disabled={locked || !!current.archived_at}
            onclick={() => (review = true)}
          >
            Zur Freigabe prüfen
          </button>
        </div>
      </div>
      <div class="between">
        <small role="status">{dirty ? 'Ungespeichert' : hint || stateOf(current)}</small><button
          class="link"
          disabled={locked || !!current.archived_at}
          onclick={() => {
            release = 'preview';
            review = true;
          }}
        >
          Vorschau
        </button>
      </div>
      {#key id}
        {#if menus}
          <PanelMenu doc={d} {rows} {lang} icons={list.icons} bind:selected={menuKey} />
        {:else if standard}
          {#if d.sectionSpec && current.kind === 'catalog' && slots[current.source_key]}
            <article>
              <b>Website-Darstellung · {slots[current.source_key]}</b>
              <small>
                Szene und Modellkatalog bleiben Aufgaben der Website. Abschnittsrollen und feste Routen
                werden vor der Freigabe geprüft.
              </small>
              {#if slotError(current.source_key, d.sections)}<p role="alert">
                  {slotError(current.source_key, d.sections)}
                </p>{/if}
            </article>
          {/if}
          <div class="between">
            <History bind:this={historyControl} rows={d.sections} {selected} choose={focusSection} />
            <button onclick={() => (quick = !quick)}>{quick ? 'Formular' : 'Schnellansicht'}</button>
          </div>
          <div class="row">
            {#if !outline}<button onclick={() => openPicker()}>Section hinzufügen</button>{/if}
            <button
              onclick={() => {
                insertIndex = -1;
                insert('richText');
              }}
            >
              <Plus size={16} />Text
            </button>
            <button
              onclick={() => {
                insertIndex = -1;
                insert('image');
              }}
            >
              <Plus size={16} />Bild
            </button>
          </div>
          {#if adding}<Picker {insert} close={() => (adding = false)} />{/if}
          {#if quick}<small>
              Statische Ansicht · Videos, Sprungmarken und Zoom in der geschützten Vorschau prüfen.
            </small>{/if}
          {#each d.sections as s, i (s)}
            <article id={'section-' + s.id} tabindex="-1">
              <div class="between">
                <button
                  class="link"
                  aria-expanded={selected === s.id || d.sections.length <= 2}
                  onclick={() => focusSection(s.id)}
                >
                  {i + 1} · {label(s)} · {s.title?.[lang] ??
                    (typeof s.title === 'string' ? s.title : '')}
                </button>
                <div class="row">
                  <button disabled={!i} aria-label="Nach oben" onclick={() => reorder(i, -1)}>
                    ↑
                  </button><button
                    disabled={i === d.sections.length - 1}
                    aria-label="Nach unten"
                    onclick={() => reorder(i, 1)}
                  >
                    ↓
                  </button>
                </div>
              </div>
              {#if quick}
                {const render = $derived(preview(s, lang, false))}
                {#if render.rows}<Sections sections={render.rows} />{:else}<small>
                    {render.message}
                  </small>{/if}
              {:else if d.sections.length <= 2 || selected === s.id}
                <div class="row">
                  <button onclick={() => openPicker(i)}>Davor</button><button
                    onclick={() => openPicker(i + 1)}
                  >
                    Danach
                  </button>
                  <button
                    onclick={() => {
                      checkpoint();
                      const row = copySection(s, id);
                      d.sections.splice(i + 1, 0, row);
                      void focusSection(row.id);
                    }}
                  >
                    Duplizieren
                  </button>
                  <button
                    onclick={() => {
                      if (confirm('Abschnitt in beiden Sprachen entfernen?')) {
                        checkpoint();
                        d.sections.splice(i, 1);
                        void focusSection(d.sections[Math.min(i, d.sections.length - 1)]?.id ?? '');
                      }
                    }}
                  >
                    Entfernen
                  </button>
                </div>
                {#if i === 0}<a
                    class="link"
                    href={'/raeumlich?page=' + id}
                    target="_blank"
                    rel="noopener"
                  >
                    Räumliche Inhalte · Szene öffnen ↗
                  </a>{/if}
                <SectionForm
                  section={s}
                  own={id}
                  {lang}
                  assets={detail.assets}
                  bind:uploading
                  remember={checkpoint}
                />
                <details>
                  <summary>Abschnittslayout</summary><SectionForm
                    section={s}
                    own={id}
                    {lang}
                    layout
                    assets={detail.assets}
                    bind:uploading
                    remember={checkpoint}
                  />
                </details>
                <div class="between">
                  <small>#{s.id}</small><button
                    class="link"
                    onclick={() => {
                      checkpoint();
                      if (editAnchor(s)) selected = s.id;
                    }}
                  >
                    Anker ändern
                  </button>
                </div>
              {/if}
            </article>
          {/each}
        {:else}<article>
            <h2>{category(current)}</h2>
            <p>
              {d.template === 'model'
                ? 'Das Modell besitzt einen eigenen Editor.'
                : 'Die bestehende Website rendert die Abschnitte dieser Seite.'} Die Adresse bleibt an die
              Vorlage gebunden.
            </p>
            {#if current.live}<a
                class="link"
                target="_blank"
                rel="noreferrer"
                href={list.site + href(lang, current.published?.[lang] ?? '')}
              >
                Auf Website ansehen ↗
              </a>{/if}
          </article>{/if}
      {/key}
    </main>
    <aside class={{ front: tab === 'Details', inspector: true }}>
      <div class="between">
        <h2>Details</h2>
        <small>{stateOf(current)}</small>
      </div>
      {#if current.archived_at}<button disabled={locked} onclick={() => command('restore')}>
          Wiederherstellen
        </button>
      {:else if !menus}
        <button disabled={locked} onclick={() => command('create', { parent: id })}>
          <Plus size={16} />Unterseite anlegen
        </button>
        <Field obj={d} field="title" label="Titel" {lang} />
        <Field obj={d} field="navigationTitle" label="Navigationstitel" {lang} />
        <Field obj={d} field="description" label="Beschreibung" {lang} rows={3} />
        {#if current.share}<button
            class="link"
            onclick={async () => {
              await navigator.clipboard.writeText(list.site + '/go/' + current?.share);
              hint = 'Link kopiert';
            }}
          >
            Link kopieren · /go/{current.share}
          </button>{/if}
        {#if !pos.home}<label>
            Hauptposition · Verschieben nach<select disabled={!standard} bind:value={pos.parentId}>
              {#each pages.filter((x) => !x.archived_at && x.id !== id) as x}<option value={x.id}>
                  {name(x)}
                </option>{/each}
            </select>
          </label>
          {#if pos.parentId !== current.parent || pos.kept}<label>
              Adressen<select bind:value={recalculate}>
                <option value={false}>Adressen behalten</option><option value={true}>
                  Adressen neu berechnen
                </option>
              </select>
            </label>
            {#if !recalculate && current.share}<small>
                Wir behalten die zuletzt veröffentlichten Pfade für DE und EN. Abweichende Entwurfspfade
                werden ersetzt.
              </small>{/if}{/if}
          <div class="row">
            <button disabled={locked || at < 1} onclick={() => order(current!, siblings[at - 1])}>
              ↑ Nach oben
            </button><button
              disabled={locked || at >= siblings.length - 1}
              onclick={() => order(current!, siblings[at + 1])}
            >
              ↓ Nach unten
            </button>
          </div>
          <label>
            Segment · {d.slugMode?.[lang] === 'auto' && !current.share ? 'automatisch' : 'fest'}
            <input
              disabled={!standard}
              value={segment(lang)}
              oninput={(e) => manual(e.currentTarget.value)}
            />
          </label>
          {#if standard}
            <button
              class="link"
              onclick={() => {
                const s = slugFor(d.title[lang]);
                if (confirm(s + ' übernehmen?')) manual(s);
              }}
            >
              Aus Titel neu vorschlagen
            </button>
            <label>
              Abweichender Pfad<input
                placeholder="Aus Elternkette ableiten"
                value={pos.explicit?.[lang] ?? ''}
                oninput={(e) => {
                  pos.explicit ??= {};
                  delete pos.kept;
                  if (e.currentTarget.value) pos.explicit[lang] = e.currentTarget.value;
                  else delete pos.explicit[lang];
                }}
              />
            </label>
          {/if}{/if}
        {#each locales as l}
          <small>
            {l.toUpperCase()} · {pos.explicit?.[l] ? 'explizit' : 'abgeleitet'}<br />Entwurf {current.path
              ? href(l, current.path[l])
              : '–'}<br />Aktiv {current.published ? href(l, current.published[l]) : '–'}
          </small>
        {/each}
        <details>
          <summary>SEO & Auffindbarkeit</summary>
          {#if d.pageTitle}<small>
              Frühere Titelangabe · {typeof d.pageTitle === 'string' ? d.pageTitle : d.pageTitle[lang]}.
              Die SEO-Vorgabe und die Hauptposition sind maßgeblich.
            </small>{/if}
          {#if d.bodyLayout || d.bodySpacing}<small>
              Seitenrahmen · {d.bodyLayout} / {d.bodySpacing}
            </small>{/if}
          <small>Eigener Titel hat Vorrang. Leer lassen für Seitentitel mit Website-Vorlage.</small>
          <label>
            <input
              type="checkbox"
              checked={d.hideSocial ?? false}
              onchange={(e) => {
                if (e.currentTarget.checked || Object.hasOwn(JSON.parse(initial), 'hideSocial'))
                  d.hideSocial = e.currentTarget.checked;
                else delete d.hideSocial;
              }}
            />Vorschaubild beim Teilen ausblenden
          </label>
          <Field obj={d} field="seoTitle" optional label="SEO-Titel" {lang} />
          <Field obj={d} field="seoDescription" optional label="SEO-Beschreibung" {lang} rows={3} />
          {#each [['searchable', 'Interne Suche'], ['sitemap', 'Sitemap'], ['indexable', 'Indexierung']] as f}<label
              class="inline"
            >
              <input type="checkbox" bind:checked={d[f[0]]} />{f[1]}
            </label>{/each}
          {#if !d.indexable && d.sitemap}<small>Die Sitemap nennt die URL trotz noindex.</small>{/if}
        </details>
        <details>
          <summary>Anker & Pfadhistorie</summary>{#each current.anchors as a}<small>#{a}</small>{/each}
          {#each detail.paths as p}<small>{p.namespace} /{p.path}</small>{/each}
        </details>
        <Incoming entries={detail.incoming} />
        {#if standard}<button disabled={locked} onclick={() => command('duplicate')}>
            <Files size={16} />Duplizieren
          </button>{/if}
        {#if !pos.home}<button disabled={locked} onclick={() => command('archive')}>
            Archivieren
          </button>{/if}
      {:else}<p>
          Leere Beschriftungen übernehmen den Navigationstitel des Ziels. Für externe Links beide
          Sprachen eintragen.
        </p>
        <p>Die Reihenfolge gilt nur für diesen Bereich. Seiten und ihre Adressen bleiben erhalten.</p>
      {/if}
      <small>Aktiv {current.live ? 'v' + current.live : '–'} · Entwurf v{current.version}</small>
      <small>{current.source_key}<br />{id}</small>
      {#if dirty}<button onclick={() => run(() => load(id))}>Änderungen verwerfen</button>{/if}
    </aside>
  {/if}
</div>
{#if review && current}<Review
    {list}
    {current}
    {lang}
    preview={release === 'preview'}
    close={(reload) => {
      review = false;
      release = '';
      if (reload) run(() => load(id));
    }}
  />{/if}
