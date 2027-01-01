<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Undo from '@lucide/svelte/icons/undo-2';
  import Layers from '@lucide/svelte/icons/layers';
  import ModelView from '#lib/ModelView.svelte';
  import Nav from '#lib/Nav.svelte';
  import DomainForm from '#lib/DomainForm.svelte';
  import Review from '#lib/Review.svelte';
  import { labels, type Family } from '#lib/domain.js';
  import { type Fields, type Locale, status } from '#lib/content.js';
  import { collection, display } from '#lib/collections.js';
  import { recover } from '#lib/document.js';
  import { reflect } from '#lib/selection.js';
  import { activeBlock, detailOrder } from '#lib/detail.js';
  import DetailSections from '#lib/DetailSections.svelte';
  const tabs = ['Allgemeine Informationen', 'Detail-Sections'];
  let mounted = $state(false),
    active = $state(''),
    uploading = $state(false);
  $effect(() => {
    if (!mounted) return;
    const selection = d && tab === 1 && detailOrder(d).includes(active) ? active : undefined;
    reflect({
      type: family,
      id,
      lang,
      tab: id ? (tab === 1 ? 'details' : 'general') : undefined,
      section: selection
    });
  });
  let list = $state<Fields>({ rows: [] }),
    rows: Fields[] = $derived(list.rows),
    family = $state<Family>('model'),
    lang = $state<Locale>('de');
  let detail = $state<Fields>(),
    d = $derived(detail?.draft as Fields | undefined),
    id = $state(''),
    current = $derived(rows.find((x) => x.id === id)),
    q = $state(''),
    filter = $state(''),
    warning = $state(''),
    notice = $state(''),
    tab = $state(0),
    busy = $state(false),
    review = $state(''),
    base = $state(''),
    pane = $state(false);
  let dirty = $derived(!!d && JSON.stringify(d) !== base);
  let log = $state<string[]>([]),
    cursor = '',
    restoring = false;
  const visible = $derived(
    rows
      .filter(
        (x) =>
          x.family === family &&
          (filter === 'Archiv' ? !!x.archived_at : !x.archived_at) &&
          (filter !== 'Offen' || x.version !== x.live) &&
          (filter !== 'Prüfen' || x.problem) &&
          [x.source_key, x.title?.de, x.title?.en, x.code]
            .join(' ')
            .toLowerCase()
            .includes(q.trim().toLowerCase())
      )
      .sort((a, b) => a.rank - b.rank || display(a, lang).localeCompare(display(b, lang), lang))
  );
  function remember() {}
  $effect(() => {
    const value = JSON.stringify(d);
    untrack(() => {
      if (!restoring && cursor && value && value !== cursor) log = [...log.slice(-39), cursor];
      cursor = value;
      restoring = false;
    });
  });
  function undo() {
    if (detail && log.length) {
      restoring = true;
      detail.draft = JSON.parse(log.pop()!);
    }
  }
  beforeNavigate((n) => {
    if (dirty && (n.willUnload || !confirm('Ungespeicherte Eingaben verwerfen?'))) n.cancel();
  });
  async function run(work: () => Promise<void>) {
    if (busy) return;
    busy = true;
    warning = '';
    notice = '';
    try {
      await work();
    } catch (e) {
      warning = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  async function refresh() {
    try {
      list = await collection();
    } catch (e) {
      warning = (e as Error).message;
    }
  }
  async function show(next: string, keep = false) {
    const fresh = next ? await collection('?id=' + next) : undefined;
    const x = rows.find((x) => x.id === next);
    if (x && fresh?.version !== x.version) throw Error('Versionskonflikt · Liste aktualisieren');
    if (x) family = x.family;
    id = next;
    detail = fresh;
    log = [];
    cursor = '';
    base = JSON.stringify(fresh?.draft) ?? '';
    pane = !!fresh;
    if (!keep) {
      tab = 0;
      active = '';
    }
    await tick();
    if (!keep) document.querySelector<HTMLElement>('.workspace-heading')?.focus();
  }
  function open(next = '', type = family) {
    if (dirty && !confirm('Ungespeicherte Eingaben verwerfen?')) return;
    void run(async () => {
      if (type !== family) {
        filter = '';
        q = '';
      }
      family = type;
      await show(next);
    });
  }
  function reload() {
    void run(async () => {
      list = await collection();
      await show(id, true);
    });
  }
  function command(action: string) {
    if (busy || (dirty && !['save', 'discard'].includes(action))) return;
    if (
      action === 'discard' &&
      (!detail?.can_discard ||
        !confirm(
          'Entwurf „' +
            (d?.title?.[lang] || current?.source_key || 'Neuer Eintrag') +
            '“ für beide Sprachen endgültig verwerfen? Auch ungespeicherte Eingaben gehen verloren. Zugeordnete Medien bleiben erhalten.'
        ))
    )
      return;
    let code: string | null = null;
    if (family === 'reference' && ['create', 'copy'].includes(action)) {
      code = prompt('Eindeutige Referenzkennung');
      if (!code) return;
    }
    if (action === 'archive' && !confirm('Diesen Eintrag archivieren?')) return;
    void run(async () => {
      const result = await collection('', {
        action,
        family,
        code,
        generation: list.generation,
        settingsVersion: detail?.settings?.version,
        ...(action === 'discard' ? { confirm: true } : {}),
        ...(action === 'create' ? {} : { id, version: detail?.version }),
        ...(action === 'save' ? { draft: d } : {})
      });
      list = await collection();
      if (action === 'discard' && result.discarded) {
        await show('');
        notice = 'Entwurf verworfen';
        return;
      }
      const saved = rows.find((x) => x.id === result.id);
      if (saved?.version !== result.version) throw Error('Versionskonflikt beim Nachlesen');
      if (action === 'archive' || action === 'restore') filter = action === 'archive' ? 'Archiv' : '';
      if (action === 'create' || action === 'copy') {
        filter = '';
        q = '';
      }
      await show(result.id, action === 'save');
      notice = action === 'save' ? 'Entwurf gespeichert' : 'Eintrag aktualisiert';
    });
  }
  onMount(() => {
    void run(async () => {
      const p = new URLSearchParams(location.search);
      if (p.get('lang') === 'en') lang = 'en';
      if (Object.hasOwn(labels, p.get('type') ?? '')) family = p.get('type') as Family;
      list = await collection();
      if (p.get('id')) await show(p.get('id')!);
      const t = p.get('tab');
      if (
        family === 'model' &&
        d &&
        (['1', '3', '4', 'details'].includes(t ?? '') || p.has('section'))
      ) {
        tab = 1;
        active =
          p.get('section') ??
          { '1': 'description', '3': 'assembly-instructions', '4': 'related' }[t ?? ''] ??
          '';
        if (!detailOrder(d).includes(active)) active = '';
      }
      mounted = true;
    });
  });
</script>

<svelte:head><title>Sammlungen · Spatial Studio</title></svelte:head>
<header class="topbar">
  <a href="/" class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</a><Nav
    area="domains"
  />
</header>
<div class={['catalog', { pane }]} inert={busy} aria-busy={busy}>
  <aside>
    <div class="between">
      <h2>Sammlungen</h2>
      <small>Stand {list.generation ?? '…'}</small>
    </div>
    <a class="link" href="/sammlungen/typen">Felder & Sammlungstypen →</a>
    <div class="types">
      {#each Object.entries(labels) as [key, label]}
        <button aria-pressed={key === family} onclick={() => open('', key as Family)}>
          {label}<small>{rows.filter((x) => x.family === key && !x.archived_at).length}</small>
        </button>
      {/each}
    </div>
    <div class="between">
      <strong>{labels[family]}</strong>{#if family !== 'kit'}<button
          disabled={dirty}
          class="primary"
          onclick={() => command('create')}
        >
          <Plus size={16} />Neu
        </button>{/if}
    </div>
    <div class="filters">
      <label>
        <Search size={16} /><input
          aria-label="Katalog durchsuchen"
          type="search"
          placeholder="Suchen"
          bind:value={q}
        />
      </label>
      <select aria-label="Status" bind:value={filter}>
        <option value="">Alle</option><option>Offen</option><option>Prüfen</option><option>
          Archiv
        </option>
      </select>
    </div>
    <div class="items">
      {#each visible as x (x.id)}
        <button aria-pressed={id === x.id} onclick={() => open(x.id)}>
          {#if x.poster}<img src={x.poster.replace('/private/', '/thumb/')} alt="" loading="lazy" />{/if}
          <span>
            {display(x, lang)}<small>
              {x.archived_at ? 'Archiviert' : x.problem ? 'Prüfen' : status(x.version, x.live)} · v{x.version}
            </small>
          </span>
        </button>
      {:else}<p>Keine Einträge</p>{/each}
    </div>
  </aside>
  <main>
    {#if warning}<div role="alert">
        {warning}
        {#if d}<button onclick={() => recover(d!, 'sammlung')}>Eigenen Entwurf sichern</button>
          <button
            onclick={() => {
              if (!dirty || confirm('Eigene Eingaben verwerfen?')) reload();
            }}
          >
            Neu laden
          </button>{/if}
      </div>{/if}
    {#if current && d && detail}
      <header class="actions">
        <div class="between">
          <div>
            <button class="back" onclick={() => (pane = false)}>← Liste</button><small>
              {labels[family]} / {current.source_key}
            </small>
            <h1 class="workspace-heading" tabindex="-1">{d.title?.[lang] || 'Neuer Eintrag'}</h1>
          </div>
          <div class="row">
            {#each ['de', 'en'] as l}<button
                aria-pressed={l === lang}
                onclick={() => (lang = l as Locale)}
              >
                {l.toUpperCase()}
              </button>{/each}
            <button title="Rückgängig" aria-label="Rückgängig" disabled={!log.length} onclick={undo}>
              <Undo size={16} />
            </button>
            {#if detail.can_discard}<button class="discard" onclick={() => command('discard')}>
                Entwurf verwerfen
              </button>{/if}
            <button
              disabled={uploading || !dirty || !!current.archived_at}
              onclick={() => command('save')}
            >
              Speichern
            </button>
            <button disabled={dirty || !!current.archived_at} onclick={() => (review = 'preview')}>
              Vorschau
            </button>
            <button
              class="primary"
              disabled={dirty || !!current.archived_at}
              onclick={() => (review = 'publish')}
            >
              Freigabe prüfen
            </button>
          </div>
        </div>
        <small role="status">
          {dirty ? 'Ungespeicherte Eingaben' : notice || status(current.version, current.live)} · v{detail.version}
          · {current.live ? 'aktiv v' + current.live : 'privat'}
        </small>
        {#if family === 'model'}<div class="tabs">
            {#each tabs as title, i}<button
                aria-pressed={i === tab}
                disabled={uploading}
                onclick={() => (tab = i)}
              >
                {title}
              </button>{/each}
          </div>{/if}
      </header>
      <div class="columns">
        <article inert={!!current.archived_at}>
          <small>
            Texte · {lang.toUpperCase()} &nbsp; / &nbsp; Zuordnung, Dateien und Reihenfolge · DE + EN
          </small>
          {#if family === 'model' && tab === 1}
            {#key id}<DetailSections
                doc={d}
                own={id}
                {lang}
                assets={detail.assets}
                bind:uploading
                bind:active
              >
                {#snippet special(block: string)}
                  <DomainForm
                    d={d!}
                    settings={detail?.settings?.draft}
                    {rows}
                    current={current!}
                    {lang}
                    {block}
                    {remember}
                    {refresh}
                    {reload}
                  />
                {/snippet}
              </DetailSections>{/key}
          {:else}
            {#key id}<DomainForm
                {d}
                settings={detail.settings?.draft}
                {rows}
                {current}
                {lang}
                {remember}
                {refresh}
                {reload}
              />{/key}
            {#if family === 'kit' || family === 'model'}
              {const kit = $derived(family === 'kit' ? id : d.kitId)}
              <div class="between">
                <h2>3D-Modell</h2>
                {#if family === 'model'}<a
                    class="link"
                    href={'/raeumlich?model=' + id + '&lang=' + lang}
                    target="_blank"
                    rel="noopener"
                  >
                    Modell in Szene öffnen ↗
                  </a>{/if}
              </div>
              {#if kit}{#key kit}<ModelView source={kit} title={display(current, lang)} />{/key}
              {:else}<small>Für die 3D-Ansicht einen geprüften Bausatz auswählen.</small>{/if}
            {/if}
          {/if}
        </article>
        {#if tab === 0}<section>
            <h2>Stand</h2>
            {#each ['de', 'en'] as l}<small>
                {l.toUpperCase()} · {d.title?.[l] &&
                (family !== 'model' ||
                  (d.description?.[l] && (!activeBlock(d, 'description') || d.story.headline?.[l])))
                  ? 'Grundtexte vorhanden'
                  : 'Texte ergänzen'}
              </small>{/each}
            {#if family === 'model' && (!d.poster || !d.kitId || !d.designerId || (activeBlock(d, 'included') && !d.story.included.image.src))}
              <small class="note">
                Fehlt · {[
                  !d.poster && 'Poster',
                  !d.kitId && 'Bausatz',
                  !d.designerId && 'Designer',
                  activeBlock(d, 'included') && !d.story.included.image.src && 'Übersichtsbild'
                ]
                  .filter(Boolean)
                  .join(', ')}
              </small>{/if}
            {#if current.share}<a
                class="link"
                target="_blank"
                rel="noopener"
                href={list.site + '/go/' + current.share}
              >
                /go/{current.share} ↗
              </a>{/if}
            {#if current.live && current.published}<a
                class="link"
                target="_blank"
                rel="noopener"
                href={list.site + '/' + lang + '/' + current.published[lang]}
              >
                Auf Website ansehen ↗
              </a>{/if}
            {#if !detail.can_discard && !current.live && family !== 'kit'}<small>
                Einträge mit Verweisen, früherer Freigabe, Importbindung oder gesicherter Vorschau
                bleiben geschützt.
              </small>{/if}
            <h2>Verwendungen</h2>
            {#each detail.uses as x}
              <a
                class="use"
                href={(x.family
                  ? '/sammlungen'
                  : x.kind === 'post'
                    ? '/editor/' + x.source_key
                    : '/seiten') +
                  '?id=' +
                  x.id +
                  '&lang=' +
                  lang +
                  '&tab=' +
                  (x.role === 'kit' ? 3 : x.role === 'series' || x.role === 'designer' ? 2 : 4)}
              >
                {display(x, lang)}<small>{x.status} · {x.pointer}</small>
              </a>
            {:else}<small>Keine direkten Verweise</small>{/each}
            {#if family !== 'kit'}
              {#if current.archived_at}<button onclick={() => command('restore')}>
                  Wiederherstellen
                </button>
              {:else}<button disabled={dirty} onclick={() => command('copy')}>Duplizieren</button>
                <button disabled={dirty} onclick={() => command('archive')}>
                  Archivieren
                </button>{/if}{/if}
          </section>{/if}
      </div>
    {:else}
      <div class="between">
        <div>
          <small>Sammlungen</small>
          <h1>{labels[family]}</h1>
        </div>
        <div class="row">
          {#each ['de', 'en'] as l}<button
              aria-pressed={l === lang}
              onclick={() => (lang = l as Locale)}
            >
              {l.toUpperCase()}
            </button>{/each}
        </div>
      </div>
      {#if notice}<p role="status">{notice}</p>{/if}
      <div class="gallery">
        {#each visible as x (x.id)}
          <button onclick={() => open(x.id)}>
            {#if x.poster}<img
                src={x.poster.replace('/private/', '/thumb/')}
                loading="lazy"
                alt=""
              />{:else}<Layers size={24} />{/if}
            <strong>{display(x, lang)}</strong>
            <small>{status(x.version, x.live)} · {x.uses} Verwendungen</small>
          </button>
        {/each}
      </div>
    {/if}
  </main>
</div>
{#if review && current}<Review
    {list}
    {current}
    {lang}
    preview={review === 'preview'}
    close={(changed) => {
      review = '';
      if (changed) reload();
    }}
  />{/if}

<style>
  button.discard {
    color: var(--red);
  }
  .catalog {
    height: calc(100dvh - 68px);
    display: grid;
    grid-template-columns: clamp(256px, 21vw, 338px) minmax(0, 1fr);
    --surface: white;
  }
  aside,
  main {
    overflow: auto;
    min-width: 0;
    padding: 22px;
  }
  aside,
  .actions,
  article,
  section,
  .gallery button {
    background: var(--surface);
  }
  aside {
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  main {
    padding: clamp(15px, 2.4vw, 36px);
  }
  h1,
  .use,
  .items button {
    overflow-wrap: anywhere;
  }
  .types,
  .items,
  .gallery,
  .filters,
  .columns,
  article,
  section {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .types {
    gap: 4px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line);
  }
  .types button,
  .items button,
  .tabs button {
    box-shadow: none;
    background: transparent;
    border-color: transparent;
    text-align: left;
    justify-content: space-between;
    font-size: 13px;
    padding: 7px;
  }
  button[aria-pressed='true'] {
    background: var(--pale);
    color: var(--teal);
    border-color: #72bbb5;
  }
  .filters {
    grid-template-columns: 1fr 90px;
  }
  .filters label {
    position: relative;
  }
  .filters label :global(svg) {
    position: absolute;
    left: 8px;
    top: 11px;
  }
  .filters input {
    padding-left: 30px;
  }
  .items {
    gap: 3px;
  }
  .items img {
    height: 42px;
    width: 42px;
    object-fit: contain;
    border-radius: 6px;
  }
  .items button {
    justify-content: flex-start;
  }
  .items small,
  .use small {
    display: block;
    font-weight: 450;
  }
  .gallery {
    margin-top: 24px;
    grid-template-columns: repeat(auto-fill, minmax(min(270px, 100%), 1fr));
    gap: 20px;
  }
  .gallery button {
    display: grid;
    justify-content: stretch;
    gap: 8px;
    text-align: left;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: var(--shadow);
  }
  .gallery strong {
    font-size: 17px;
  }
  .gallery img {
    width: 100%;
    object-fit: contain;
    aspect-ratio: 1.55;
    border-radius: 10px;
    background: var(--soft);
  }
  .gallery button:hover {
    border-color: var(--teal);
  }
  .columns {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }
  article,
  section,
  .actions {
    border-radius: 14px;
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
    padding: 20px;
    gap: 16px;
  }
  .actions {
    margin-bottom: 20px;
  }
  .actions .between {
    flex-wrap: wrap;
  }
  .tabs {
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
    margin-top: 12px;
  }
  section h2 {
    font-size: 14px;
  }
  .use,
  .note {
    background: var(--soft);
    border-radius: 8px;
    padding: 9px;
    font-size: 13px;
  }
  .use:hover {
    color: var(--teal);
  }
  .back {
    display: none;
  }
  main :global([role='alert']) {
    padding: 13px;
    margin: 0 0 10px;
    background: var(--surface);
  }
  .catalog :global(.row) {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .catalog :global(input),
  .catalog :global(select),
  .catalog :global(textarea) {
    max-width: 100%;
  }
  .columns :global(label) {
    min-width: 0;
  }

  @media (max-width: 740px) {
    .catalog {
      height: auto;
      min-height: calc(100dvh - 52px);
      display: block;
    }
    .catalog.pane aside,
    .catalog:not(.pane) main {
      display: none;
    }
    .back {
      display: inline-flex;
    }
    .items img {
      width: 70px;
      height: 60px;
    }
    main {
      overflow: visible;
    }
    article,
    section,
    .actions {
      padding: 12px;
    }
    .types {
      grid-template-columns: 1fr 1fr;
    }
    .catalog :global(.between) {
      flex-wrap: wrap;
    }
  }
  @media (prefers-color-scheme: dark) {
    .catalog {
      background: #121c22;
      --surface: #1c2933;
      color: #e5eff5;
      --line: #364957;
      --soft: #273944;
      --teal: #5cddd4;
      --pale: #133f40;
      --muted: #a9bdca;
      color-scheme: dark;
    }
    .catalog
      :global(
        :is(
          input,
          textarea,
          select,
          dialog,
          .inventory,
          .entry-row,
          button:not(.primary):not([aria-pressed='true'])
        )
      ) {
      background-color: var(--surface);
      color: inherit;
      border-color: var(--line);
    }
    .catalog :global(.primary) {
      background-color: #007f7c;
    }
  }
</style>
