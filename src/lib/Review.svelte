<script lang="ts">
  import { groups, type Group } from './website.ts';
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
  let target = $state(''),
    show = $state(false),
    mobile = $state(false),
    locale = $state<Locale>('de');
  function revoke() {
    if (data?.release) void request('', { action: 'revoke', release: data.release }).catch(() => {});
  }
  function cancel() {
    revoke();
    close(false);
  }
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
      groups[x?.group_id as Group]?.[0] ||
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
      if (action === 'prepare') {
        data = result;
        target =
          result.changes.find((x: Fields) => x.id === current.id && x.path !== undefined)?.id ??
          result.changes.find((x: Fields) => x.path && x.fields.length)?.id ??
          result.changes.find((x: Fields) => x.path === '')?.id ??
          '';
        show = preview;
      } else close(true);
    } catch (e) {
      warning = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    locale = lang;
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
    if (!busy) cancel();
  }}
>
  <div class="between">
    <h2>{data ? 'Freigabevergleich' : 'Gemeinsam freigeben'} · Stand {list.generation}</h2>
    <button disabled={busy} onclick={cancel}>Schließen</button>
  </div>
  {#if warning}<div role="alert">{warning}</div>
    {#each rows.filter((x) => warning.includes(x.source_key) || warning.includes(x.id)) as x}<a
        class="link"
        target="_blank"
        rel="noopener"
        href={x.family
          ? '/sammlungen?id=' + x.id
          : x.kind === 'post'
            ? '/editor/' + x.source_key
            : x.group_id
              ? '/website?group=' + x.group_id
              : (x.area ? '/navigation' : '/seiten') + '?id=' + x.id}
      >
        Zur Fundstelle · {name(x.id)} ↗
      </a>{/each}
  {/if}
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
            <small>
              · {x.family ?? x.kind} · v{x.version}
              {x.live ? ' / aktiv v' + x.live : ' / privat'}
            </small>
          </span>
          <select aria-label={name(x.id)} bind:value={selected[x.id]}>
            <option value="">Unberührt</option><option value="include">Entwurf v{x.version}</option>
            {#if x.live && !x.home && !x.area && !x.group_id}<option value="remove">
                Zurücknehmen
              </option>{/if}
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
          revoke();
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
    {#if target}
      <div class="row">
        <button onclick={() => (show = !show)}>{show ? 'Vergleich zeigen' : 'Website-Vorschau'}</button>
        {#if show}<select aria-label="Vorschauseite" bind:value={target}>
            {#each data.changes.filter((x: Fields) => x.lang === locale && x.path !== undefined) as x}<option
                value={x.id}
              >
                {name(x.id)}
              </option>{/each}
          </select>
          <select aria-label="Vorschausprache" bind:value={locale}>
            <option value="de">DE</option><option value="en">EN</option>
          </select>
          <button onclick={() => (mobile = !mobile)}>{mobile ? 'Desktop' : 'Mobil'}</button>{/if}
      </div>
      {#if show}<iframe
          title="Private Website-Vorschau"
          sandbox="allow-same-origin"
          style:width={mobile ? '390px' : '100%'}
          src={'/proof/' + data.release + '?document=' + target + '&lang=' + locale}
        ></iframe>{/if}
    {/if}
    <h2>Ausgewählt</h2>
    {#each data.selection as s}<span>
        {name(s.id)} · v{s.version}
        {s.remove ? 'zurücknehmen' : ''}
      </span>{/each}
    {#each data.withdrawals as edge}<small>
        {name(edge.target_id)} · bisher {edge.role} aus {name(edge.source_id)} · {edge.locale}
        {edge.pointer}
      </small>{/each}
    {#if data.files?.length}
      <details open>
        <summary>Dateien im Stand · {data.files.length}</summary>
        {#each data.files as file}<small>
            {file.added ? 'Hinzu' : 'Entfällt'} · {file.name} · {file.id.slice(-8)}
          </small>{/each}
      </details>
    {/if}
    {#if data.changes.some((x: Fields) => x.impact?.length) || data.overrides?.length}
      <h3>Räumliche Änderungen</h3>
      {#each data.overrides ?? [] as row}
        <small>{name(row.id)} · {row.key} · {row.fields.join(' · ')}</small>
      {/each}
      {#each data.changes.filter((x: Fields) => x.impact?.length) as row}
        <details open={row.lang === lang}>
          <summary>
            {name(row.id)} · {row.lang.toUpperCase()} · {data.selection.some(
              (s: Fields) => s.id === row.id
            )
              ? 'direkt'
              : 'indirekt'}
          </summary>
          {#each row.impact as note}<small>{note}</small>{/each}
        </details>
      {/each}
    {/if}
    {#if current.group_id}
      <h3>{groups[current.group_id as Group][1]}</h3>
      {#each data.changes
        .filter((x: Fields) => x.source === 'Dokument' || x.path === '' || x.fields.some((f: Fields) => f.path === '/seoTitle'))
        .slice(0, 8) as x}
        <small>
          {name(x.id)} · {x.lang.toUpperCase()} · {x.title} · {x.source}{x.source === 'Dokument'
            ? ' · lokale Ausnahme'
            : ''}
        </small>
      {/each}
    {/if}
    {#each data.changes.filter((x: Fields) => x.cards?.length) as x}
      <details open>
        <summary>{name(x.id)} · {x.lang.toUpperCase()} · Karten</summary>
        {#each x.cards as card}
          <p>{card.list} · {card.name} · {card.from ?? '–'} → {card.to ?? '–'} · {card.reason}</p>
        {/each}
      </details>
    {/each}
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
  iframe {
    height: 60vh;
    max-width: 100%;
    margin: auto;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  dialog:has(iframe) {
    width: min(96vw, 1500px);
  }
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
