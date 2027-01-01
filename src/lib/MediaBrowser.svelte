<script lang="ts">
  import FilmShelf from './FilmShelf.svelte';
  import Removal from './Removal.svelte';
  import Variants from './Variants.svelte';
  import { onMount, tick } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import Upload from '@lucide/svelte/icons/upload';
  import Folder from '@lucide/svelte/icons/folder';
  import Library from '@lucide/svelte/icons/images';
  import List from '@lucide/svelte/icons/list';
  import Layers from '@lucide/svelte/icons/layers';
  import Grid from '@lucide/svelte/icons/layout-grid';
  import X from '@lucide/svelte/icons/x';
  import Arrow from '@lucide/svelte/icons/arrow-right';
  import Search from '@lucide/svelte/icons/search';
  import Filter from '@lucide/svelte/icons/sliders-horizontal';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import File from '@lucide/svelte/icons/file';
  import Check from '@lucide/svelte/icons/check';
  import {
    api,
    isPhoto,
    role,
    upload,
    type FileVersion,
    type Detail,
    type Listing,
    type Use,
    metadata
  } from './library.ts';
  import type { Asset, Locale } from './content.ts';
  import './library.css';
  let {
    pick,
    film,
    provider,
    close,
    lang = 'de',
    field = '',
    profile = 'image',
    current = ''
  }: {
    film?: (src: string) => void;
    provider?: string;
    pick?: (a: Asset) => void;
    close?: () => void;
    lang?: Locale;
    field?: string;
    profile?: string;
    current?: string;
  } = $props();
  let q = $state(''),
    collection = $state(''),
    usage = $state(''),
    mime = $state(''),
    status = $state(''),
    order = $state('new'),
    offset = $state(0),
    list = $state(false),
    loading = $state(true),
    busy = $state(false),
    message = $state(''),
    notice = $state(''),
    show = $state(false),
    filters = $state(false),
    tab = $state('Details');
  let result = $state<Listing>({ rows: [], total: 0, count: 0, collections: [] }),
    detail = $state<Detail>(),
    file = $state(''),
    meta = $state(metadata()),
    tags = $state(''),
    groups = $state(''),
    locale = $state<Locale>('de'),
    progress = $state(-1),
    selected = $state<Use[]>([]),
    adopt = $state(false),
    mode = $state(''),
    stage = $state('');
  let input: HTMLInputElement,
    search: HTMLInputElement,
    repeat: HTMLInputElement,
    confirmDialog: HTMLDialogElement,
    panel: HTMLElement,
    scroller: HTMLElement,
    trigger: HTMLElement | undefined,
    timer: ReturnType<typeof setTimeout>,
    seq = 0,
    read = 0;
  let opening = $state(false);
  let version = $derived(detail?.files.find((x) => x.id === file));
  let uses = $derived(detail?.uses ?? []);
  let choices = $derived(
    uses.filter(
      (u) =>
        u.stage === 'Entwurf' &&
        ['post', 'page', 'catalog', 'menu', 'object'].includes(u.kind) &&
        (!u.shared || u.locale === 'de') &&
        !!u.locator &&
        u.file !== file &&
        ['src', 'srcDark', 'poster', 'sourcePdf', 'downloadFile'].includes(u.role)
    )
  );
  let dirty = $derived(
    !!detail &&
      (JSON.stringify(meta) !== JSON.stringify(detail.meta) ||
        tags !== detail.meta.tags.join(', ') ||
        groups !== detail.meta.collections.join(', '))
  );
  let confirmDirty = () => !dirty || confirm('Ungespeicherte Angaben verwerfen?');
  beforeNavigate(({ cancel }) => {
    if (!confirmDirty()) cancel();
  });
  import { reflect } from './selection.js';
  let mounted = $state(false);
  $effect(() => {
    if (mounted && !pick)
      reflect({
        id: detail?.id,
        file: detail ? file : undefined,
        tab: detail ? tab : undefined,
        lang: locale,
        type: mime
      });
  });
  onMount(() => {
    locale = lang;
    if (pick) search.focus();
    const params = new URLSearchParams(location.search);
    const type = params.get('type');
    if (
      !pick &&
      type &&
      [
        'video',
        'image',
        'application/pdf',
        'model/gltf-binary',
        'image/vnd.radiance',
        'application/json'
      ].includes(type)
    )
      mime = type;
    if (!pick && params.get('lang') === 'en') locale = 'en';
    const id = pick ? '' : params.get('id');
    void refresh(false, id ?? '').then(() => {
      if (id && detail?.id === id) {
        const t = params.get('tab');
        if (t && ['Details', 'Versionen', 'Verwendungen'].includes(t)) tab = t;
        if (detail.files.some((f) => f.id === params.get('file'))) file = params.get('file')!;
      }
      mounted = true;
    });
    return () => clearTimeout(timer);
  });
  const words = (s: string) =>
    Array.from(
      new Set(
        s
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
  function reset() {
    q = collection = usage = status = mime = '';
    offset = 0;
    void refresh();
  }
  function changed() {
    offset = 0;
    void refresh();
  }
  function find() {
    clearTimeout(timer);
    timer = setTimeout(changed, 240);
  }
  function fail(e: unknown) {
    message = e instanceof Error ? e.message : 'Verbindung prüfen';
  }
  async function refresh(keep = false, id = '') {
    loading = true;
    message = '';
    const token = ++seq;
    const params = new URLSearchParams({
      q,
      collection,
      usage,
      status: pick ? 'pick' : status,
      mime: pick ? profile : mime,
      order,
      offset: String(offset)
    });
    try {
      const next = await api<Listing>('?' + params);
      if (token !== seq) return;
      result = next;
      if (!keep) scroller.scrollTop = 0;
      if (id) await inspect(id, true);
      else if (!keep && !dirty && !show) {
        if (next.rows.length && window.innerWidth > 960)
          await inspect(next.rows.find((x) => x.file === current)?.id ?? next.rows[0].id, false);
        else {
          detail = undefined;
          opening = false;
          read++;
        }
      }
    } catch (e) {
      fail(e);
    } finally {
      if (token === seq) loading = false;
    }
  }
  async function inspect(id: string, open = true, force = false) {
    if (open) trigger = document.activeElement as HTMLElement;
    if (!force && busy) return;
    if (!force && detail?.id === id) {
      // A repeated click or a matching search must never reset edits in this panel.
      read++;
      opening = false;
      if (open && window.innerWidth <= 960) {
        show = true;
        await tick();
        panel.focus();
      }
      return;
    }
    if (!force && !confirmDirty()) return;
    opening = true;
    const token = ++read;
    message = '';
    try {
      const d = await api<Detail>('?id=' + id);
      if (token !== read) return;
      detail = d;
      meta = structuredClone(d.meta);
      tags = d.meta.tags.join(', ');
      groups = d.meta.collections.join(', ');
      selected = [];
      stage = '';
      file = d.files.find((x) => x.id === current)?.id ?? d.files[0].id;
      if (!force) tab = pick ? 'Versionen' : 'Details';
      show = open && window.innerWidth <= 960;
      opening = false;
      await tick();
      if (panel) {
        panel.scrollTop = 0;
        if (show) panel.focus();
      }
    } catch (e) {
      if (token === read) fail(e);
    } finally {
      if (token === read) opening = false;
    }
  }
  function leave() {
    show = filters = false;
    tick().then(() => trigger?.focus());
  }
  function matches(mime: string) {
    return profile === 'image'
      ? isPhoto(mime)
      : profile === 'video'
        ? provider !== 'youtube' && ['video/mp4', 'video/webm'].includes(mime)
        : mime === profile;
  }
  function choose(v: FileVersion) {
    if (pick && detail && matches(v.mime))
      pick({
        id: v.id,
        mime: v.mime,
        width: v.width,
        height: v.height,
        name: v.name,
        defaults: detail.meta.alt
      });
  }
  const retry = new Map<string, string>();
  async function send(node: HTMLInputElement, replace = false) {
    const f = node.files?.[0];
    if (!f || !confirmDirty()) return;
    const target = replace ? detail : undefined;
    node.value = '';
    progress = 0;
    busy = true;
    message = notice = '';
    const key = [target?.id, f.name, f.size, f.lastModified].join('|');
    if (!retry.has(key)) retry.set(key, crypto.randomUUID());
    try {
      const a = await upload(f, target, (p) => (progress = p), retry.get(key)!);
      retry.delete(key);
      q = usage = collection = mime = status = '';
      order = 'new';
      offset = 0;
      await inspect(a.id, true, true);
      file = a.file;
      tab = 'Versionen';
      await refresh(true);
      notice = replace
        ? 'Neue Version gespeichert. Alle bisherigen Verwendungen bleiben erhalten.'
        : 'Privat hochgeladen.';
    } catch (e) {
      fail(e);
    } finally {
      progress = -1;
      busy = false;
    }
  }
  function confirmMode(next: string) {
    mode = next;
    adopt = false;
    selected = [];
    message = notice = '';
    confirmDialog.showModal();
  }
  async function apply(action: string, review = false) {
    if (!detail) return;
    busy = true;
    message = notice = '';
    const id = detail.id;
    try {
      const r = await api<{ candidate?: string }>('', {
        action,
        id,
        version: detail.version,
        file,
        meta: { ...meta, expiry: meta.expiry || null, tags: words(tags), collections: words(groups) },
        archive: !detail.archived,
        picks: selected,
        adopt,
        review,
        generation: detail.generation,
        release: detail.previous
      });
      confirmDialog.close();
      if (r.candidate) {
        location.assign('/preview/' + r.candidate);
        return;
      }
      notice =
        action === 'replace'
          ? 'Auswahl als Entwurf gespeichert.'
          : action === 'rollback'
            ? 'Vorherige Ausgabe wieder aktiv.'
            : 'Gespeichert.';
      await inspect(id, show, true);
      await refresh(true);
    } catch (e) {
      fail(e);
    } finally {
      busy = false;
    }
  }
  function switchFile(v: FileVersion) {
    file = v.id;
    selected = [];
  }
  const fmt = (mime: string) =>
    mime === 'model/gltf-binary'
      ? 'GLB'
      : mime === 'image/vnd.radiance'
        ? 'HDR'
        : mime.split('/').at(-1)?.toUpperCase();
</script>

{#snippet thumb(id: string, mime: string, allowed: boolean)}
  {#if allowed && isPhoto(mime)}<img src={'/thumb/' + id} alt="" loading="lazy" />{:else}<File
      size={36}
    /><b>{allowed ? fmt(mime) : 'Gesperrt'}</b>{/if}
{/snippet}
{#snippet warnings()}
  {#if message}<div role="alert">
      {message}
      <button
        class="link"
        onclick={() => {
          confirmDialog.close();
          if (detail) {
            if (confirmDirty()) void inspect(detail.id, show, true);
          } else void refresh();
        }}
      >
        Neu laden
      </button>
    </div>{/if}
{/snippet}
<div class={['library', { picker: !!pick, show, filters }]}>
  <input
    type="file"
    hidden
    bind:this={input}
    accept={pick
      ? profile === 'image'
        ? 'image/png,image/webp,image/jpeg'
        : profile === 'video'
          ? '.mp4,.webm'
          : profile === 'text/vtt'
            ? '.vtt'
            : '.pdf'
      : 'image/png,image/webp,image/jpeg,.pdf,.mp4,.webm,.vtt,.glb,.hdr,.json'}
    aria-label="Datei hochladen"
    onchange={() => send(input)}
  />
  <input
    type="file"
    hidden
    bind:this={repeat}
    accept={pick
      ? profile === 'image'
        ? 'image/png,image/webp,image/jpeg'
        : profile === 'video'
          ? '.mp4,.webm'
          : profile === 'text/vtt'
            ? '.vtt'
            : '.pdf'
      : 'image/png,image/webp,image/jpeg,.pdf,.mp4,.webm,.vtt,.glb,.hdr,.json'}
    aria-label="Neue Dateiversion"
    onchange={() => send(repeat, true)}
  />
  <div class="libhead between">
    <div class="inline">
      <h1>{pick ? (profile === 'image' ? 'Bild auswählen' : 'Datei auswählen') : 'Medien'}</h1>
      {#if pick}<span class="sub">{field} · {lang.toUpperCase()}</span>{/if}
    </div>
    <div class="inline">
      {#if !pick}<a class="button resources" href="/medien/freigaben">Freigaben</a>{/if}
      {#if progress >= 0}<progress value={progress} max="100" aria-label="Hochladen"></progress>{/if}
      <button class="primary" disabled={busy} onclick={() => input.click()}>
        <Upload size={16} /> Hochladen
      </button>
      {#if close}<button class="icon" aria-label="Auswahl abbrechen" onclick={close}>
          <X size={20} />
        </button>{/if}
    </div>
  </div>
  {#if !mode}{@render warnings()}{/if}
  {#if result?.pending && !pick}<div class="feedback between" role="alert">
      {result.pending} Dateien warten auf Bereinigung.
      <button
        disabled={busy}
        onclick={async () => {
          try {
            await api('', { action: 'cleanup' });
            await refresh(true);
          } catch (e) {
            fail(e);
          }
        }}
      >
        Bereinigung fortsetzen
      </button>
    </div>{/if}
  {#if notice}<div class="feedback between" role="status">
      {notice}<button class="icon" aria-label="Hinweis schließen" onclick={() => (notice = '')}>
        <X size={15} />
      </button>
    </div>{/if}
  <div class="media-grid">
    <aside class="filterside" inert={show}>
      <div class="between">
        <h2>Sammlungen</h2>
        <button class="icon mobile" aria-label="Filter schließen" onclick={leave}><X /></button>
      </div>
      <button
        class="plain folder"
        aria-pressed={!collection}
        onclick={() => {
          collection = '';
          changed();
        }}
      >
        <Library size={17} /> Alle Medien <small>{result.total}</small>
      </button>
      {#each result.collections as group}
        <button
          class="plain folder"
          aria-pressed={collection === group}
          onclick={() => {
            collection = group;
            changed();
          }}
        >
          <Folder size={17} />{group}
        </button>
      {/each}
      {#if !result.collections.length}<p class="muted">
          Sammlungen lassen sich in den Details zuordnen.
        </p>{/if}
      <hr />
      <div class="between">
        <h2>Filter</h2>
        <button class="link" onclick={reset}>Zurücksetzen</button>
      </div>
      {#if !pick}<label>
          Medientyp<select bind:value={mime} onchange={() => queueMicrotask(changed)}>
            <option value="">Alle Typen</option><option value="application/pdf">PDF</option><option
              value="video"
            >
              Video
            </option><option value="model/gltf-binary">GLB</option><option value="image/vnd.radiance">
              HDR
            </option><option value="application/json">Baufolge / Inspektion</option><option
              value="image"
            >
              Bilder
            </option><option value="image/webp"> WebP </option><option value="image/png">
              PNG
            </option><option value="image/jpeg">JPEG</option>
          </select>
        </label>{/if}
      <label>
        Nutzung<select bind:value={usage} onchange={() => queueMicrotask(changed)}>
          <option value="">Alle</option><option value="live">Aktiv ausgeliefert</option><option
            value="draft"
          >
            Im Entwurf
          </option><option value="private">Neueste privat</option><option value="history">
            Früher aktiv
          </option><option value="unused"> Unbenutzt </option>
        </select>
      </label>
      {#if !pick}<label>
          Status<select bind:value={status} onchange={() => queueMicrotask(changed)}>
            <option value="">Ohne Archiv</option><option value="missing">
              Alt-Text oder Rechte fehlen
            </option><option value="blocked">Gesperrt / abgelaufen</option><option value="archive">
              Archiviert
            </option><option value="all">Alle inkl. Archiv</option>
          </select>
        </label>{/if}
      <button class="primary mobile" onclick={leave}>Treffer zeigen</button>
    </aside>
    <section class="results" inert={show || filters}>
      <div class="media-tools inline">
        <button class="mobile" aria-label="Filter öffnen" onclick={() => (filters = true)}>
          <Filter size={17} />
        </button>
        <div class="query">
          <Search size={17} /><input
            bind:this={search}
            type="search"
            aria-label="Medien durchsuchen"
            placeholder="Name, Alt-Text, Tag oder Quelle"
            bind:value={q}
            oninput={find}
          />
        </div>
        <select aria-label="Sortierung" bind:value={order} onchange={() => queueMicrotask(changed)}>
          <option value="new">Neueste zuerst</option><option value="old">Älteste zuerst</option><option
            value="name"
          >
            Name A–Z
          </option>
        </select>
        <div class="segment view-switch">
          <button aria-label="Raster" aria-pressed={!list} onclick={() => (list = false)}>
            <Grid size={17} />
          </button><button aria-label="Liste" aria-pressed={list} onclick={() => (list = true)}>
            <List size={18} />
          </button>
        </div>
      </div>
      <div class="pages between">
        <span>
          {collection || ((pick ? profile : mime) === 'video' ? 'Lokale Videodateien' : 'Alle Medien')} · {loading
            ? 'Lädt …'
            : result.count + ' Treffer'}
        </span>
        <div class="inline">
          <small>{result.count ? offset + 1 : 0}–{Math.min(result.count, offset + 24)}</small>
          <button
            class="icon"
            aria-label="Vorherige Seite"
            disabled={!offset || loading}
            onclick={() => {
              offset -= 24;
              void refresh();
            }}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            class="icon"
            aria-label="Nächste Seite"
            disabled={result.count <= offset + 24 || loading}
            onclick={() => {
              offset += 24;
              void refresh();
            }}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div class="scroll" bind:this={scroller}>
        {#if pick ? profile === 'video' && film : mime === 'video'}
          <FilmShelf
            {q}
            {provider}
            pick={film}
            filters={[collection, usage, status, q].filter(Boolean).join(' · ')}
          />
        {/if}
        <div class={['cards', { list }]} aria-busy={loading}>
          {#each result.rows as a (a.id)}
            <button
              class="card"
              data-file={a.file}
              aria-pressed={a.id === detail?.id}
              onclick={() => inspect(a.id)}
            >
              <span class="photo">
                {@render thumb(a.file, a.mime, a.allowed)}
                <span class="filetype">{fmt(a.mime)}</span>
                {#if a.id === detail?.id}<span class="selected"><Check size={14} /></span>{/if}
              </span>
              <span class="info">
                <strong>{a.title?.[lang] || a.name}</strong>
                <span class="versions">
                  <Layers size={13} /> V{a.n} · {a.archived
                    ? 'Archiv'
                    : !a.allowed
                      ? 'Gesperrt'
                      : !a.released
                        ? 'Privat'
                        : a.live.includes(a.n)
                          ? 'Aktiv'
                          : 'Historie'}
                </span>
              </span>
              <span class="states">
                {#if a.live.length}<span class="pill">
                    {a.indirect ? 'Quelle für aktive Vorschauen' : 'Aktiv'} · V{a.live.join(', V')}
                  </span>{:else}<small>
                    {a.uses ? a.uses + ' im Entwurf' : a.history ? 'Historie' : 'Unbenutzt'}
                  </small>{/if}
              </span>
            </button>
          {:else}
            <div class="empty">
              <Library size={36} />
              <h2>
                {loading
                  ? 'Medien werden geladen …'
                  : (pick ? profile : mime) === 'video'
                    ? 'Keine lokalen Videos gefunden'
                    : 'Keine Medien gefunden'}
              </h2>
              <button onclick={reset}>Filter zurücksetzen</button>
            </div>
          {/each}
        </div>
      </div>
    </section>
    <aside
      inert={filters || busy}
      aria-busy={opening || busy}
      class="inspector"
      tabindex="-1"
      bind:this={panel}
    >
      {#if opening}<p>Medium wird geladen …</p>{:else if detail && version}
        <div class="between">
          <h2>{meta.title[locale] || detail.name}</h2>
          <button class="icon mobile" aria-label="Zurück zu Medien" onclick={leave}><X /></button>
        </div>
        {#if version.spec}<small>
            {version.spec.pages ? version.spec.pages + ' Seiten · ' : ''}{version.spec.size
              ? Math.ceil(version.spec.size / 1024) + ' KiB'
              : ''}
          </small>{/if}
        {#if version.spec?.group}<p>Gruppe {version.spec.group} · {version.spec.role}</p>{/if}
        {#if version.spec?.triangles}<small>
            {version.spec.meshes} Meshes · {version.spec.vertices} Punkte · {version.spec.triangles} Dreiecke
          </small>{/if}
        {#if version.allowed && version.released}<a
            class="link"
            href={'/media/' + file}
            target="_blank"
            rel="noreferrer"
          >
            Öffentliche Datei ↗
          </a>{/if}
        {#if version.recipe}<small>
            Seite {version.recipe.page} · {version.recipe.engine} · {version.recipe.max}px
          </small>{/if}
        {#if !pick && version.mime === 'application/pdf'}<a
            class="button"
            href={'/medien/freigaben?file=' + version.id}
          >
            Vorschauseiten auswählen
          </a>{/if}
        {#if version.mime.startsWith('video/') && version.allowed}
          <video style="width:100%" controls muted preload="none" src={'/private/' + file}></video>
        {:else}<div class="inspectphoto photo">
            {@render thumb(version.id, version.mime, version.allowed)}
          </div>{/if}
        <div class="between">
          <small>
            V{version.n} · {fmt(version.mime)}
            {version.width ? '· ' + version.width + ' × ' + version.height + ' px' : ''}
          </small>
          {#if version.allowed}<a
              class="link"
              href={'/private/' + version.id}
              target="_blank"
              rel="noreferrer"
            >
              Original ↗
            </a>{/if}
        </div>
        {#if !pick}
          <div class="tabs">
            {#each ['Details', 'Versionen', 'Verwendungen'] as t}<button
                class="plain"
                aria-pressed={tab === t}
                onclick={() => (tab = t)}
              >
                {t}
              </button>{/each}
          </div>
        {/if}
        {#if tab === 'Details'}
          <div class="between">
            <b>Redaktionelle Angaben</b>
            <div class="segment">
              {#each ['de', 'en'] as l}<button
                  aria-pressed={locale === l}
                  onclick={() => (locale = l as Locale)}
                >
                  {l.toUpperCase()}
                </button>{/each}
            </div>
          </div>
          <label>Anzeigename<input bind:value={meta.title[locale]} placeholder={detail.name} /></label>
          <label>Standard-Alt-Text<textarea rows="2" bind:value={meta.alt[locale]}></textarea></label>
          <label>Beschreibung<textarea rows="2" bind:value={meta.description[locale]}></textarea></label>
          <label>Sammlungen<input bind:value={groups} placeholder="Mit Komma trennen" /></label>
          <label>Tags<input bind:value={tags} placeholder="Mit Komma trennen" /></label>
          <label>Quelle<input bind:value={meta.source} /></label>
          <label>Urheber<input bind:value={meta.creator} /></label>
          <label>Rechtehinweis<textarea bind:value={meta.rights}></textarea></label>
          <label>
            Nutzbar bis einschließlich (UTC)<input
              type="date"
              value={meta.expiry ?? ''}
              onchange={(e) => (meta.expiry = e.currentTarget.value || null)}
            />
          </label>
          <small>Nach Ablauf werden auch bisher freigegebene Dateien und Ableitungen gesperrt.</small>
          <button class="primary sticky" disabled={busy || !dirty} onclick={() => apply('save')}>
            Angaben speichern
          </button>
          <button disabled={busy || dirty} onclick={() => apply('archive')}>
            {detail.archived ? 'Aus Archiv holen' : 'Archivieren'}
          </button>
          <small>Im Archiv bleibt die bisherige Auslieferung erhalten.</small>
          {#if isPhoto(version.mime)}{#key detail.id}<Removal
                {detail}
                disabled={dirty || busy}
                done={async (pending) => {
                  detail = undefined;
                  show = false;
                  notice = pending ? 'Bereinigung ausstehend' : 'Motiv und Dateien gelöscht';
                  await refresh();
                }}
              />{/key}{/if}
        {:else if tab === 'Versionen'}
          <b>{detail.files.length} {detail.files.length === 1 ? 'Dateiversion' : 'Dateiversionen'}</b>
          {#if isPhoto(version.mime)}<Variants
              {detail}
              {version}
              pick={!!pick}
              {choose}
              disabled={busy || dirty}
              reload={async () => {
                if (detail) {
                  await inspect(detail.id, show, true);
                  await refresh(true);
                }
              }}
            />{/if}
          {#each detail.files as v}
            <button class="version" aria-pressed={v.id === file} onclick={() => switchFile(v)}>
              <span class="mini photo">{@render thumb(v.id, v.mime, v.allowed)}</span>
              <span>
                <strong>V{v.n} · {v.name}</strong><small>
                  {new Date(v.created_at).toLocaleDateString('de-DE')} · {!v.allowed
                    ? 'Gesperrt'
                    : v.active
                      ? 'Aktiv'
                      : v.released
                        ? 'Historie'
                        : 'Privat'}
                </small>
              </span>
            </button>
          {/each}
          {#if pick}
            <button
              class="primary sticky"
              disabled={!version.allowed ||
                detail.archived ||
                (pick !== undefined && !matches(version.mime))}
              onclick={() => version && choose(version)}
            >
              V{version.n} übernehmen
            </button>
          {:else}
            <button
              disabled={busy || dirty || detail.archived || !!version.source_file}
              onclick={() => repeat.click()}
            >
              <Upload size={16} /> Neue Dateiversion
            </button>
            <small>Verwendungen bleiben an ihre bisherige Version gebunden.</small>
            <button
              class="danger"
              disabled={busy || dirty || !version.allowed}
              onclick={() => confirmMode('block')}
            >
              Datei V{version.n} sperren
            </button>
          {/if}
        {/if}
        {#if !pick && tab !== 'Details'}
          <button
            class="primary"
            disabled={dirty || busy || !choices.length || !version.allowed || detail.archived}
            onclick={() => confirmMode('replace')}
          >
            Verwendungen aktualisieren
          </button>
        {/if}
        {#if tab === 'Verwendungen'}
          <label>
            Kontext<select bind:value={stage}>
              <option value="">
                Alle ({uses.length})
              </option>{#each ['Entwurf', 'Aktiv', 'Historie'] as s}<option>{s}</option>{/each}
            </select>
          </label>
          {#each uses.filter((u) => !stage || u.stage === stage) as u}
            <div class="usage">
              <small>
                {u.stage}
                {u.generation ? '· #' + u.generation : ''} · {u.locale.toUpperCase()} · {role(u)} · V{u.n}
                {u.page ? ' · PDF V' + u.source_version + ' / S. ' + u.page : ''}
                {!u.allowed ? '· Gesperrt' : ''}
              </small>
              <strong>{u.label}</strong><small>{u.trail || u.section || 'Dokument'} · {u.pointer}</small>
              {#if u.kind === 'post'}<a
                  class="link"
                  href={'/editor/' + u.key + '?locale=' + u.locale + '&section=' + (u.section ?? '')}
                >
                  Zum Entwurf ↗
                </a>{:else if ['catalog', 'page', 'menu'].includes(u.kind)}<a
                  class="link"
                  href={u.kind === 'menu'
                    ? '/website?group=' + u.key.replace(/^website-/, '') + '&lang=' + u.locale
                    : '/seiten' +
                      '?id=' +
                      u.id +
                      '&lang=' +
                      u.locale +
                      '&section=' +
                      (u.section ?? '') +
                      '&field=' +
                      encodeURIComponent(u.pointer)}
                >
                  Zum Entwurf ↗
                </a>{/if}
            </div>
          {:else}<p class="muted">Keine Verwendungen</p>{/each}
          {#if detail.previous}<button disabled={dirty || busy} onclick={() => confirmMode('rollback')}>
              Letzte Freigabe zurücksetzen
            </button>{/if}
        {/if}
      {:else}<div class="empty"><Library size={30} />Medium auswählen</div>{/if}
    </aside>
  </div>
  <dialog bind:this={confirmDialog} onclose={() => (mode = '')} aria-label="Auswirkungen prüfen">
    {#if detail && version && mode}
      <div class="between">
        <h2>
          {mode === 'replace'
            ? 'Verwendungen aktualisieren'
            : mode === 'block'
              ? 'Datei sperren'
              : 'Freigabe zurücksetzen'}
        </h2>
        <button class="icon" aria-label="Schließen" onclick={() => confirmDialog.close()}>
          <X size={18} />
        </button>
      </div>
      {#if mode === 'replace'}
        <p>
          Nur markierte Stellen wechseln auf V{version.n}. Die Website ändert sich erst bei der Freigabe.
        </p>
        {#if choices.some((x) => x.inherited !== undefined)}<label class="inline">
            <input type="checkbox" bind:checked={adopt} />Aktuellen Standard-Alt-Text für markierte,
            geerbte Werte übernehmen
          </label>{/if}
        <div class="compare">
          {#each choices as u}
            <label class="difference">
              <input
                type="checkbox"
                checked={selected.includes(u)}
                onchange={(e) =>
                  (selected = e.currentTarget.checked
                    ? [...selected, u]
                    : selected.filter((s) => s !== u))}
              />
              <span class="mini photo">{@render thumb(u.file, version.mime, u.allowed)}</span><Arrow
                size={16}
              /><span class="mini photo">{@render thumb(file, version.mime, true)}</span>
              <span>
                <strong>{u.label}</strong><small>
                  {u.shared ? 'Gemeinsam · DE und EN' : u.locale.toUpperCase()} · {u.trail ||
                    u.section ||
                    'Dokument'} · {role(u)} · {u.pointer}
                  · V{u.n} → V{version.n}
                </small>{#if u.inherited !== undefined}<small>
                    Geerbt · {u.inherited || '–'} → {adopt && selected.includes(u)
                      ? meta.alt[u.locale] || 'fehlt'
                      : u.inherited || '–'}
                  </small>{/if}{#if u.dirty}<em>Andere Entwurfsänderungen</em>{/if}
              </span>
            </label>
          {/each}
        </div>
        <div class="between actions">
          <b>{selected.length} von {choices.length}</b><button
            disabled={busy || !selected.length}
            onclick={() => apply('replace')}
          >
            Nur als Entwurf
          </button><button
            class="primary"
            disabled={busy || !selected.length || selected.some((u) => u.dirty)}
            onclick={() => apply('replace', true)}
          >
            Zur Freigabe prüfen
          </button>
        </div>
      {:else if mode === 'block'}
        <p>
          V{version.n} und abhängige Vorschauen sofort und dauerhaft am Ursprung sperren. Betroffene Releases
          sind danach nicht mehr aktivierbar. Fremde Kopien können bleiben.
        </p>
        <div class="compare">
          {#each uses.filter((u) => u.file === file || u.source_file === file) as u}<p>
              {u.stage}
              {u.generation ? '#' + u.generation : ''} · {u.label} · {u.locale.toUpperCase()} · {role(u)}
            </p>{:else}Keine Verwendungen{/each}
        </div>
        <button class="danger" disabled={busy} onclick={() => apply('block')}>Jetzt sperren</button>
      {:else}
        <p>
          Gesamte Website von Generation {detail.generation} auf die vorherige Ausgabe {detail.previous} zurücksetzen.
          Entwürfe bleiben bestehen.
        </p>
        <button class="primary" disabled={busy} onclick={() => apply('rollback')}>
          Vorherige Ausgabe aktivieren
        </button>
      {/if}
      {@render warnings()}
    {/if}
  </dialog>
</div>
