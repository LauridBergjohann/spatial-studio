<script lang="ts">
  import { onMount } from 'svelte';
  import { type Fields, type Locale } from './content.ts';
  import { request } from './structure.ts';
  let {
    list,
    current,
    lang,
    close,
    preview
  }: {
    list: Fields;
    current: Fields;
    lang: Locale;
    close: (reload: boolean) => void;
    preview: boolean;
  } = $props();
  let dialog: HTMLDialogElement,
    selected = $state<Record<string, string>>({}),
    data = $state<Fields>(),
    warning = $state(''),
    busy = $state(false),
    group = $state(''),
    generation = $state('');
  let rows: Fields[] = $derived(list.rows.filter((x: Fields) => !x.archived_at));
  function name(id: string) {
    const x = rows.find((y) => y.id === id);
    return (
      x?.title?.[lang] ||
      ({ main: 'Hauptmenü', footer: 'Footer' } as Fields)[x?.area] ||
      x?.source_key ||
      'Medium'
    );
  }
  async function run(action: string, release?: string) {
    busy = true;
    warning = '';
    try {
      const result = await request('', {
        action,
        generation: list.generation,
        release,
        ...(action === 'prepare'
          ? {
              selection: rows
                .filter((x) => selected[x.id])
                .map((x) => ({ id: x.id, version: x.version, remove: selected[x.id] === 'remove' }))
            }
          : {})
      });
      if (action === 'prepare') data = result;
      else close(true);
    } catch (e) {
      warning = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    selected[current.id] = 'include';
    dialog.showModal();
    if (preview) run('prepare');
  });
</script>

<dialog
  class="sheet"
  bind:this={dialog}
  oncancel={(e) => {
    e.preventDefault();
    if (!busy) close(false);
  }}
>
  <div class="between">
    <h2>{data ? 'Freigabevergleich' : 'Gemeinsam freigeben'} · Stand {list.generation}</h2>
    <button disabled={busy} onclick={() => close(false)}>Schließen</button>
  </div>
  {#if warning}<div role="alert">{warning}</div>{/if}
  {#if !data}
    <div class="between">
      <input
        placeholder="Seite, Menü oder Beitrag auswählen"
        aria-label="Auswahl filtern"
        bind:value={group}
      /><button class="primary" disabled={busy} onclick={() => run('prepare')}>Prüfen</button>
    </div>
    <section>
      {#each rows
        .filter((x) => name(x.id).toLowerCase().includes(group.toLowerCase()))
        .sort((a, b) => Number(!!selected[b.id]) - Number(!!selected[a.id])) as x (x.id)}
        <div class="between">
          <span>
            {name(x.id)}
            <small> · {x.kind} · v{x.version} {x.live ? ' / aktiv v' + x.live : ' / privat'}</small>
          </span>
          <select aria-label={name(x.id)} bind:value={selected[x.id]}>
            <option value="">Unberührt</option><option value="include">Entwurf v{x.version}</option>
            {#if x.live && !x.home && !x.area}<option value="remove">Zurücknehmen</option>{/if}
          </select>
        </div>
      {/each}
    </section>
    <details>
      <summary>Früheren Stand wiederherstellen</summary>
      <div class="row">
        <select bind:value={generation} aria-label="Früherer Stand">
          <option value="">Stand auswählen</option>{#each list.history.slice(1) as h}<option
              value={h.generation}
            >
              Stand {h.generation} · {h.reason} · {h.release_id.slice(-8)}
            </option>{/each}
        </select>
        <button
          disabled={busy || !generation}
          onclick={() => {
            if (
              confirm(
                'Gesamte Website auf Stand ' + generation + ' zurücksetzen? Entwürfe bleiben erhalten.'
              )
            )
              run('rollback', list.history.find((h: Fields) => h.generation === generation).release_id);
          }}
        >
          Wiederherstellen
        </button>
      </div>
    </details>
  {:else}
    <div class="between">
      <button
        onclick={() => {
          data = undefined;
          warning = '';
        }}
      >
        Auswahl ändern
      </button>
      <button class="primary" disabled={busy} onclick={() => run('activate', data?.release)}>
        Jetzt aktivieren
      </button>
    </div>
    <h2>Ausgewählt</h2>
    {#each data.selection as s}<span>
        {name(s.id)} · v{s.version}
        {s.remove ? 'zurücknehmen' : ''}
      </span>{/each}
    {#if data.paths.length}
      <h2>Adressen im Teilbaum</h2>
      {#each data.paths as path}
        <div class="path">
          <b>{name(path.document_id)} · {path.locale.toUpperCase()}</b>
          <span>
            {path.before == null ? 'Neu' : '/' + path.locale + '/' + path.before} →
            <strong>/{path.locale}/{path.after}</strong>
          </span>
          <small>
            {path.exception ? 'Expliziter Pfad' : 'Abgeleitet'} · Suche {path.search === 'true'
              ? 'an'
              : 'aus'} · Sitemap {path.sitemap === 'true' ? 'an' : 'aus'}
          </small>
          {#each path.incoming ?? [] as r}<small>{name(r.id)} · {r.role} {r.field}</small>{/each}
        </div>
      {/each}
    {/if}
    {#each ['Ausgewählte Änderungen', 'Neu berechnete Ausgaben', 'Unverändert'] as section, i}
      <details open={i < 2}>
        <summary>{section}</summary>
        {#each data.changes.filter( (x: Fields) => (i === 2 ? !x.fields.length : x.fields.length && data?.selection.some((s: Fields) => s.id === x.id) === (i === 0)) ) as change}
          <details>
            <summary>
              {name(change.id)} · {change.lang.toUpperCase()}
              {change.removed ? 'entfällt' : ''} · {change.fields.length} Felder
            </summary>
            {#each change.fields as field}<p>
                <small>{field.path}</small>
                {field.before ?? '–'} → <b>{field.after ?? '–'}</b>
              </p>{/each}
          </details>
        {/each}
      </details>{/each}
  {/if}
</dialog>

<style>
  .path {
    display: grid;
    gap: 4px;
    padding: 12px;
    background: var(--soft);
    border-radius: 8px;
  }
  .path strong {
    color: var(--teal);
  }
  section {
    overflow: auto;
    max-height: 47vh;
  }
  section div {
    padding: 7px;
    border-top: 1px solid var(--line);
  }
  select {
    width: auto;
    max-width: 49%;
  }
  details details {
    margin-left: 15px;
  }
  p {
    padding: 7px 0;
    border-top: 1px solid var(--line);
  }
</style>
