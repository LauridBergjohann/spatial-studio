<script lang="ts">
  import { tick, untrack, onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { Sections } from '@page-sections/svelte';
  import '@page-sections/svelte/styles.css';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import FileText from '@lucide/svelte/icons/file-text';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import Copy from '@lucide/svelte/icons/copy';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Eye from '@lucide/svelte/icons/eye';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Monitor from '@lucide/svelte/icons/monitor';
  import Smartphone from '@lucide/svelte/icons/smartphone';
  import Sun from '@lucide/svelte/icons/sun';
  import Moon from '@lucide/svelte/icons/moon';
  import Download from '@lucide/svelte/icons/download';
  import Save from '@lucide/svelte/icons/save';
  import CloudCheck from '@lucide/svelte/icons/cloud-check';
  import Check from '@lucide/svelte/icons/check';
  import Image from '@lucide/svelte/icons/image';
  import Columns2 from '@lucide/svelte/icons/columns-2';
  import AlignLeft from '@lucide/svelte/icons/align-left';
  import PanelLeft from '@lucide/svelte/icons/panel-left';
  import CodeXml from '@lucide/svelte/icons/code-xml';
  import MousePointer2 from '@lucide/svelte/icons/mouse-pointer-2';
  import Picker from './Picker.svelte';
  import Outline from './Outline.svelte';
  import History from './History.svelte';
  import { copySection, editAnchor } from './document.ts';
  let historyControl = $state<History>();
  let form = $state(false),
    where = $state('end');
  import Properties from './Properties.svelte';
  import {
    locales,
    resolveSections,
    withDefaults,
    editors,
    localize,
    status,
    type Locale,
    type Section,
    type Draft,
    type Asset,
    mediaPattern
  } from './content.ts';
  import { action, label, move, title, sectionOf, preview } from './editor.ts';
  import './editor.css';
  let {
    initial
  }: {
    initial: {
      projects: import('./content.ts').Fields[];
      activeVideos: Record<string, string | null>;
      diagnostics: string;
      site: string;
      taken: string[];
      identity: string;
      document: { share: string | null; draft: Draft; version: number; released_version: number | null };
      assets: Asset[];
    };
  } = $props();
  const start = untrack(() => initial);
  let draft = $state(structuredClone(start.document.draft));
  let assets = $state(structuredClone(start.assets));
  let version = $state(start.document.version);
  let share = $state(start.document.share);
  let released = $state(start.document.released_version);
  let saved = $state(JSON.stringify(start.document.draft));
  let lang = $state<Locale>('de');
  let selected = $state(start.document.draft.sections.find((s) => s.type === 'comparison')?.id ?? '');
  let section = $derived(draft.sections.find((s) => s.id === selected));
  let index = $derived(draft.sections.findIndex((s) => s.id === selected));
  let tab = $state('Inhalt'),
    pane = $state('Vorschau');
  let full = $state(false),
    mobile = $state(false),
    dark = $state(false);
  let adding = $state(false),
    busy = $state(false),
    uploading = $state(false);
  let raw = $state(''),
    original = $state(''),
    jsonError = $state('');
  let dirtyJson = $derived(tab === 'JSON' && raw !== original);
  let dirty = $derived(dirtyJson || saved !== JSON.stringify(draft));
  let message = $state(''),
    problem = $state(start.diagnostics);
  let canvas: HTMLElement,
    inspector = $state<HTMLElement>();
  const icons: Record<string, typeof FileText> = {
    richText: AlignLeft,
    image: Image,
    mediaText: PanelLeft,
    comparison: Columns2
  };
  const SelectionIcon = $derived(section ? (icons[section.type] ?? CodeXml) : FileText);
  const entry = $derived(draft.title[lang] || 'Ohne Titel');
  const displayStatus = $derived(status(dirty ? version + 1 : version, released));
  const blocked = $derived(busy || uploading);
  function showSelection(behavior: ScrollBehavior = 'smooth') {
    const node = Array.from(canvas?.querySelectorAll<HTMLElement>('.preview-row') ?? [])[index];
    if (node)
      canvas.scrollTo({
        top:
          canvas.scrollTop +
          node.getBoundingClientRect().top -
          canvas.getBoundingClientRect().top -
          Math.max(
            55,
            (canvas.clientHeight - node.clientHeight) * (canvas.clientWidth > 760 ? 0.89 : 0.55)
          ),
        behavior
      });
    else canvas?.scrollTo({ top: 0, behavior });
  }
  import { reflect } from './selection.js';
  let mounted = $state(false);
  $effect(() => {
    if (mounted)
      reflect({
        section: section?.id,
        locale: lang,
        tab: section ? tab : undefined,
        pane,
        meta: section ? undefined : '1'
      });
  });
  onMount(() => {
    const params = new URLSearchParams(location.search);
    lang = params.get('locale') === 'en' || params.get('lang') === 'en' ? 'en' : 'de';
    if (params.has('section') || params.has('meta')) {
      selected = draft.sections.find((s) => s.id === params.get('section'))?.id ?? '';
      changePane('Eigenschaften');
      if (selected && ['Layout', 'JSON'].includes(params.get('tab') ?? ''))
        switchTab(params.get('tab')!);
    }
    const panel = params.get('pane');
    if (panel && ['Vorschau', 'Struktur', 'Eigenschaften'].includes(panel)) pane = panel;
    mounted = true;
    document.fonts.ready.then(() => requestAnimationFrame(() => showSelection('instant')));
  });
  beforeNavigate(({ cancel, willUnload }) => {
    if (dirty && (willUnload || !confirm('Ungespeicherte Änderungen verwerfen?'))) cancel();
  });
  function checkReferences(obj: Record<string, unknown>, path = 'Section') {
    for (const [key, value] of Object.entries(obj)) {
      if ((key === 'src' || key === 'srcDark') && !assets.some((a) => value === '/private/' + a.id))
        throw new Error(path + '.' + key + ' · Bild nicht im Studio vorhanden.');
      if (value && typeof value === 'object')
        checkReferences(value as Record<string, unknown>, path + '.' + key);
    }
  }
  function applyJson() {
    if (!dirtyJson) return true;
    try {
      const candidate = JSON.parse(raw);
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate))
        throw new Error('Ein Section-Objekt eingeben.');
      for (const l of locales)
        checkReferences(resolveSections([candidate], l)[0] as unknown as Record<string, unknown>);
      if (
        draft.sections.some((s, i) => i !== index && s.id === candidate.id) ||
        candidate.id === draft.id
      )
        throw new Error('id · Bereits vergeben.');
      draft.sections[index] = candidate;
      selected = candidate.id;
      original = raw;
      jsonError = '';
      return true;
    } catch (e) {
      jsonError = (e as Error).message;
      return false;
    }
  }
  function switchTab(next: string) {
    if (!applyJson()) return;
    if (next === 'JSON') form = false;
    tab = next;
    if (tab === 'JSON') {
      raw = original = JSON.stringify(section, null, 2);
      jsonError = '';
    }
    inspector?.scrollTo(0, 0);
  }
  async function choose(id: string, fromCanvas = false) {
    if (!applyJson()) return;
    selected = id;
    adding = false;
    pane = 'Eigenschaften';
    switchTab('Inhalt');
    await tick();
    if (!fromCanvas) showSelection();
  }
  function insert(type: string) {
    if (!applyJson()) return;
    historyControl?.remember();
    const item = sectionOf(type, assets);
    draft.sections.splice(
      where === 'end' || !section ? draft.sections.length : index + Number(where === 'after'),
      0,
      item
    );
    where = 'end';
    choose(item.id);
  }
  function duplicate() {
    if (!applyJson() || !section) return;
    historyControl?.remember();
    const item = copySection(section, start.identity || draft.id);
    draft.sections.splice(index + 1, 0, item);
    choose(item.id);
  }
  function remove() {
    if (!section || !confirm('Section in beiden Sprachen entfernen?')) return;
    historyControl?.remember();
    const i = index;
    draft.sections.splice(i, 1);
    raw = original;
    choose(draft.sections[Math.min(i, draft.sections.length - 1)]?.id ?? '');
  }
  function reorder(delta: number) {
    historyControl?.remember();
    move(draft.sections, index, index + delta);
    tick().then(() => showSelection());
  }
  async function persist(release: boolean | 'check' = false) {
    problem = '';
    message = '';
    if (!applyJson() || blocked) return;
    inspector
      ?.querySelectorAll('[aria-invalid]')
      .forEach((node) => node.removeAttribute('aria-invalid'));
    const body = new FormData();
    const snapshot = JSON.stringify(draft);
    body.set('draft', snapshot);
    body.set('version', String(version));
    busy = true;
    try {
      const result = await action<{
        version: number;
        released: number | null;
        share: string | null;
        diagnostics: string;
        candidate?: string;
        draft: Draft;
      }>(release === 'check' ? 'check' : release ? 'publish' : 'save', body);
      version = result.version;
      problem = result.diagnostics;
      released = result.released;
      share = result.share;
      if (JSON.stringify(draft) === snapshot) draft = result.draft;
      saved = JSON.stringify(result.draft);
      if (result.candidate) {
        window.location.assign('/preview/' + result.candidate);
        return;
      }
      message = release ? 'Lokal veröffentlicht' : 'Entwurf gespeichert';
      setTimeout(() => (message = ''), 3300);
    } catch (e) {
      problem = (e as Error).message;
      if (release) await revealError(problem);
    } finally {
      busy = false;
    }
  }
  async function revealError(text: string) {
    const locale = text.match(/^(de|en)\b/i)?.[1]?.toLowerCase() as Locale | undefined;
    if (!locale) return;
    lang = locale;
    full = false;
    const row = text.match(/sections\.(\d+)/)?.[1];
    await choose(row ? (draft.sections[Number(row)]?.id ?? '') : '');
    const field = row
      ? text.match(/\.([A-Za-z]+) ·/)?.[1]
      : text.includes('Slug')
        ? 'slugs'
        : text.includes('Alt-Text')
          ? 'alt'
          : text.includes('Beschreibung')
            ? 'description'
            : text.includes('Titel fehlt')
              ? 'title'
              : undefined;
    if (!field) return;
    const fields = inspector?.querySelectorAll<HTMLElement>(
      '[data-field="' + field + '"] :is(input,textarea)'
    );
    const i = Number(text.match(/blocks\.(\d+)/)?.[1] ?? (text.includes('.b.') ? 1 : 0));
    const target = fields?.[i];
    if (target)
      requestAnimationFrame(() => {
        target.focus();
        target.setAttribute('aria-invalid', 'true');
        target.addEventListener(
          'input',
          () => {
            target.removeAttribute('aria-invalid');
            problem = '';
          },
          { once: true }
        );
      });
  }
  function download() {
    if (!applyJson()) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' })
    );
    a.download = draft.id + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function toggleFull() {
    if (!applyJson()) return;
    full = !full;
    pane = 'Vorschau';
    tick().then(() => showSelection('instant'));
  }
  function changePane(name: string) {
    if (!applyJson()) return;
    pane = name;
    if (name === 'Vorschau') tick().then(() => showSelection('instant'));
  }
</script>

<svelte:head><title>{entry} · Spatial Studio</title></svelte:head>
<div class={['studio', { full }]}>
  <header class="topbar">
    <a href="/" class="brand" aria-label="Alle Blogbeiträge">
      <img src="/mark.svg" alt="" width="29" /><span>Spatial Studio</span>
    </a>
    <a href="/" class="back">Blogbeiträge <ChevronRight size={16} /></a>
    <strong class="entry">{entry}</strong><span
      class={['badge', { live: displayStatus === 'Veröffentlicht' }]}
    >
      {displayStatus}
    </span>
    <button
      class={['save', { ghost: !dirty }]}
      disabled={!dirty || blocked}
      aria-label="Speichern"
      onclick={() => persist()}
    >
      {#if dirty}<Save size={17} /><span>Speichern</span>{:else}<CloudCheck size={18} /><span>
          Gespeichert
        </span>{/if}
    </button>
    <div class="segment">
      {#each locales as l}<button aria-pressed={lang === l} onclick={() => (lang = l)}>
          {l.toUpperCase()}
        </button>{/each}
    </div>
    <button onclick={toggleFull} aria-label={full ? 'Bearbeiten' : 'Vorschau'}>
      {#if full}<Pencil size={16} /><span>Bearbeiten</span>{:else}<Eye size={18} /><span>
          Vorschau
        </span>{/if}
    </button>
    <button class="link" disabled={blocked} onclick={() => persist('check')}>Prüfen</button>
    <button class="primary" disabled={blocked} onclick={() => persist(true)}>
      Lokal veröffentlichen
    </button>
  </header>
  {#if problem}<div class="notice" role="alert">
      {problem}<button class="link" onclick={() => (problem = '')}>Schließen</button>
    </div>
  {:else if message || uploading}<div class="notice" role="status">
      <Check size={16} />{uploading ? 'Bild wird verarbeitet …' : message}
    </div>{/if}
  {#if !full}
    <nav class="compact segment">
      {#each ['Struktur', 'Vorschau', 'Eigenschaften'] as name}<button
          aria-pressed={pane === name}
          onclick={() => changePane(name)}
        >
          {name}
        </button>{/each}
    </nav>
  {/if}
  <div class="workspace" inert={blocked}>
    {#if !full}
      <aside class={['outline', { shown: pane === 'Struktur' }]}>
        <a class="overview-link" href="/"><ArrowLeft size={17} />Alle Blogbeiträge</a>
        <div class="tree">
          <h2>Beitragsstruktur</h2>
          <button class={['metadata', { active: !section }]} onclick={() => choose('')}>
            <FileText size={17} />Beitragsdaten<ChevronRight size={15} />
          </button>
          {#if draft.teaserFrom || draft.coverVideo}<button class="metadata" onclick={() => choose('')}>
              <Monitor size={17} />Titelvideo · {draft.teaserFrom
                ? 'Projekt'
                : 'Eigenes Video'}<ChevronRight size={15} />
            </button>{/if}
          <Outline rows={draft.sections} {lang} {selected} choose={(id) => choose(id)} />
          <button
            class="add"
            onclick={() => {
              where = 'end';
              adding = true;
            }}
          >
            <Plus size={18} />Section hinzufügen
          </button>
          {#if adding}<Picker {insert} close={() => (adding = false)} />{/if}
        </div>
        <div class="bottom">
          <History bind:this={historyControl} rows={draft.sections} {selected} {choose} />
          {#if section}<div class="inline">
              <button
                onclick={() => {
                  where = 'before';
                  adding = true;
                }}
              >
                Davor
              </button><button
                onclick={() => {
                  where = 'after';
                  adding = true;
                }}
              >
                Danach
              </button><button
                onclick={() => {
                  if (section) {
                    historyControl?.remember();
                    if (editAnchor(section)) selected = section.id;
                  }
                }}
              >
                Anker ändern
              </button>
            </div>{/if}
          {#if section}
            <div class="tools">
              <button
                class="icon"
                aria-label="Nach oben"
                title="Nach oben"
                disabled={index <= 0}
                onclick={() => reorder(-1)}
              >
                <ArrowUp size={18} />
              </button>
              <button
                class="icon"
                aria-label="Nach unten"
                title="Nach unten"
                disabled={index >= draft.sections.length - 1}
                onclick={() => reorder(1)}
              >
                <ArrowDown size={18} />
              </button>
              <button class="icon" aria-label="Duplizieren" title="Duplizieren" onclick={duplicate}>
                <Copy size={17} />
              </button>
              <button class="icon" aria-label="Entfernen" title="Entfernen" onclick={remove}>
                <Trash2 size={17} />
              </button>
            </div>
          {/if}
          <button class="plain export" onclick={download}>
            <CodeXml size={17} />JSON exportieren<Download size={16} />
          </button>
          <small class={['feedback', { changed: dirty }]}>
            {#if !dirty}<Check size={16} />{/if}{dirty
              ? 'Ungespeicherte Änderungen'
              : 'Alle Änderungen gespeichert'}
          </small>
        </div>
      </aside>
    {/if}
    <main class={['stagearea', { shown: pane === 'Vorschau' || full }]}>
      <div class="toolbar">
        <span class="inline">
          {#if full}<Eye size={18} />Vorschau{:else}<button
              aria-pressed={form}
              onclick={() => (form = !form)}
            >
              {form ? 'Schnellansicht' : 'Formular'}
            </button>{/if}
        </span>
        <div class="inline">
          <button
            class="icon"
            aria-label="Desktop"
            aria-pressed={!mobile}
            onclick={() => (mobile = false)}
          >
            <Monitor size={18} />
          </button>
          <button class="icon" aria-label="Mobil" aria-pressed={mobile} onclick={() => (mobile = true)}>
            <Smartphone size={18} />
          </button>
        </div>
        <button
          class="icon"
          aria-label={dark ? 'Hell' : 'Dunkel'}
          title={dark ? 'Hell' : 'Dunkel'}
          onclick={() => (dark = !dark)}
        >
          {#if dark}<Moon size={18} />{:else}<Sun size={19} />{/if}
        </button>
      </div>
      <div class="canvas" bind:this={canvas}>
        {#if form && !full}<div class="fields expanded">
            <Properties
              {share}
              site={start.site}
              taken={start.taken}
              identity={start.identity}
              projects={start.projects}
              activeVideos={start.activeVideos}
              bind:draft
              {section}
              {lang}
              {assets}
              layout={false}
              bind:uploading
              remember={() => historyControl?.remember()}
            />
          </div>{:else}
          <article data-ps-theme={dark ? 'dark' : 'light'} class={{ mobile }}>
            {#if !section || full}
              {const cover = $derived(localize(draft.image, lang))}
              <div class="cover">
                {#if draft.teaserFrom || draft.coverVideo}<button
                    class="link"
                    onclick={() => {
                      full = false;
                      choose('');
                    }}
                  >
                    <Monitor size={15} /> Titelvideo · {draft.teaserFrom
                      ? start.projects.find((x) => x.key === draft.teaserFrom)?.title?.[lang] ||
                        draft.teaserFrom
                      : 'Eigene Quelle'} · Posteransicht
                  </button>{/if}
                <h1>{entry}</h1>
                <p>{draft.description[lang]}</p>
                {#if mediaPattern.test(cover.src)}<img
                    src={dark && mediaPattern.test(cover.srcDark) ? cover.srcDark : cover.src}
                    alt={cover.alt}
                  />{/if}
              </div>
            {/if}
            {#each draft.sections as row (row.id)}
              {const render = $derived(
                preview(
                  withDefaults(row, lang, (id) => assets.find((a) => a.id === id)?.defaults?.[lang]),
                  lang,
                  dark
                )
              )}
              {const Icon = $derived(icons[row.type] ?? CodeXml)}
              <div
                class={['preview-row', { current: !full && selected === row.id }]}
                data-id={row.id}
                data-kind={row.type}
              >
                <div inert={!full}>
                  {#if render.rows}
                    <Sections sections={render.rows} />
                  {:else}<p class="placeholder">{render.message}</p>{/if}
                </div>
                {#if !full}
                  <button
                    class="hit"
                    aria-label={'Auswählen · ' + title(row, lang)}
                    onclick={() => choose(row.id, true)}
                  >
                    {#if selected === row.id}<span><Icon size={14} />{label(row)}</span>{/if}
                  </button>
                {/if}
              </div>
            {:else}<p class="placeholder">Füge links die erste Section hinzu.</p>{/each}
          </article>{/if}
      </div>
    </main>
    {#if !full}
      <aside class={['properties', { shown: pane === 'Eigenschaften' }]}>
        <h2>
          <SelectionIcon size={19} />{section ? label(section) : 'Beitragsdaten'}
          {#if section}<button
              class="icon"
              title="Section duplizieren"
              aria-label="Section duplizieren"
              onclick={duplicate}
            >
              <Copy size={17} />
            </button>{/if}
        </h2>
        {#if section}
          <div class="tabs">
            {#each ['Inhalt', 'Layout', 'JSON'] as name}<button
                class="plain"
                aria-pressed={tab === name}
                onclick={() => switchTab(name)}
              >
                {name}
              </button>{/each}
          </div>
        {/if}
        <div class="fields" bind:this={inspector}>
          {#if form}<small>
              Formular in der Mitte · Für interaktive Inhalte die geschützte Vorschau nutzen.
            </small>{#if section}<Properties
                {share}
                site={start.site}
                taken={start.taken}
                identity={start.identity}
                projects={start.projects}
                activeVideos={start.activeVideos}
                bind:draft
                {section}
                {lang}
                {assets}
                layout={true}
                bind:uploading
              />{/if}
          {:else if tab === 'JSON' && section}
            <label>
              Section als JSON<textarea
                class="code"
                spellcheck="false"
                bind:value={raw}
                oninput={() => (jsonError = '')}></textarea>
            </label>
            {#if jsonError}<p role="alert">{jsonError}</p>{/if}
            <button class="primary" onclick={applyJson}>JSON übernehmen</button>
            <button
              onclick={() => {
                raw = original;
                jsonError = '';
              }}
            >
              Zurücksetzen
            </button>
          {:else}
            {#key selected}<Properties
                {share}
                site={start.site}
                taken={start.taken}
                identity={start.identity}
                projects={start.projects}
                activeVideos={start.activeVideos}
                bind:draft
                {section}
                {lang}
                {assets}
                remember={() => historyControl?.remember()}
                layout={tab === 'Layout'}
                bind:uploading
              />{/key}
          {/if}
        </div>
      </aside>
    {/if}
  </div>
</div>
