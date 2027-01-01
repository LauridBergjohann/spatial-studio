<script lang="ts">
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { groups, type Group, errorFor, example } from '../../lib/website.ts';
  import { recover } from '../../lib/document.ts';
  import { type Fields, locales, type Locale, status } from '../../lib/content.ts';
  import { request } from '../../lib/structure.ts';
  import Review from '#lib/Review.svelte';
  import Attachment from '#lib/Attachment.svelte';
  import Nav from '#lib/Nav.svelte';
  import { reflect } from '#lib/selection.js';
  $effect(() => {
    if (current?.group_id) reflect({ group: current.group_id, lang });
  });
  let list = $state<Fields>({ rows: [] }),
    current = $state<Fields>(),
    d = $state<Fields>(),
    base = $state(''),
    active = $state<Fields>({});
  let q = $state(''),
    mode = $state('all'),
    busy = $state(false),
    review = $state(false),
    preview = $state(false),
    lang = $state<Locale>('de'),
    problem = $state(''),
    hint = $state('');
  let dirty = $derived(!!d && JSON.stringify(d) !== base),
    group = $derived(d?.global as Group);
  const images: Fields = {
    logoLight: 'Logo · Hell',
    logoDark: 'Logo · Dunkel',
    share: 'Standardbild beim Teilen',
    icon: 'Website-Symbol',
    apple: 'Apple-Touch-Symbol'
  };
  function error(k: string, l: Locale) {
    const v = d?.values[k]?.[l];
    if (k === 'seo.card' && !['summary', 'summary_large_image'].includes(v))
      return 'Kartenformat wählen';
    return errorFor(v, d?.rules[k].params);
  }
  const issues = $derived(d ? Object.keys(d.rules).filter((k) => locales.some((l) => error(k, l))) : []);
  const matches = $derived(
    d
      ? Object.keys(d.rules).filter(
          (k) =>
            (mode === 'all' ||
              (mode === 'changed' && locales.some((l) => active[l]?.[k] !== d?.values[k][l])) ||
              (mode === 'missing' && issues.includes(k))) &&
            [k, d?.rules[k].label, d?.rules[k].context, ...Object.values(d?.values[k] ?? {})]
              .join(' ')
              .toLowerCase()
              .includes(q.trim().toLowerCase())
        )
      : []
  );
  function leave() {
    return !dirty || confirm('Ungespeicherte Eingaben verwerfen?');
  }
  beforeNavigate((nav) => {
    if (!leave()) nav.cancel();
  });
  async function load(key?: string, save = false) {
    if (busy || (!save && !leave())) return;
    busy = true;
    problem = '';
    hint = '';
    try {
      const sent = JSON.stringify(d);
      const written = save
        ? await request('', {
            action: 'save',
            id: current?.id,
            draft: d,
            version: current?.version,
            generation: list.generation
          })
        : undefined;
      const rows = await request('');
      const next = rows.rows.find((x: Fields) => x.group_id === (key || 'brand'));
      if (!next) {
        list = rows;
        problem = 'Website-Gruppen fehlen in diesem Datenbestand.';
        return;
      }
      const detail = await request('?id=' + next.id);
      if (detail.version !== next.version || (written && written.version !== detail.version))
        throw Error('Stand geändert. Erneut öffnen.');
      if (JSON.stringify(d) !== sent && !save) throw Error('Eingaben geändert. Bitte erneut wechseln.');
      list = rows;
      current = next;
      if (JSON.stringify(d) === sent) d = detail.draft;
      base = JSON.stringify(detail.draft);
      active = Object.fromEntries((detail.active ?? []).map((x: Fields) => [x.locale, x.vals]));
      if (!save) {
        q = '';
        mode = 'all';
        document.querySelector('main')?.scrollTo(0, 0);
      } else hint = 'Entwurf gespeichert';
    } catch (e) {
      problem = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'de';
    void load(new URLSearchParams(location.search).get('group') ?? 'brand');
  });
</script>

<svelte:head><title>Website · Spatial Studio</title></svelte:head>
<header class="topbar">
  <a href="/" class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</a><Nav
    area="website"
  />
</header>
<div class="site">
  <aside>
    <h2>Website</h2>
    {#each Object.keys(groups) as key}
      {const row = $derived(list.rows.find((x: Fields) => x.group_id === key))}
      <button class="group" aria-pressed={key === group} disabled={busy} onclick={() => load(key)}>
        {groups[key as Group][0]}
        {#if row}<small>
            {status(row.version, row.live)} · v{row.version}{row.live ? ' / aktiv v' + row.live : ''}
          </small>{/if}
      </button>
    {/each}
  </aside>
  <main>
    {#if problem}<div role="alert">
        {problem}
        {#if d}<button onclick={() => recover(d!, 'website')}>Eigenen Entwurf sichern</button><button
            onclick={() => load(group)}
          >
            Neu laden
          </button>{/if}
      </div>{/if}
    {#if d && current}
      <section class="actions">
        <div class="between">
          <div>
            <h1>{groups[group][0]}</h1>
            <p>{groups[group][1]}</p>
          </div>
          <div class="row">
            <button disabled={busy || !dirty} onclick={() => load(group, true)}>Speichern</button>
            <button
              disabled={busy || dirty}
              onclick={() => {
                preview = true;
                review = true;
              }}
            >
              Vorschau
            </button>
            <button
              class="primary"
              disabled={busy || dirty}
              onclick={() => {
                preview = false;
                review = true;
              }}
            >
              Zur Freigabe prüfen
            </button>
          </div>
        </div>
        <small role="status">
          {dirty ? 'Ungespeicherte Eingaben' : hint || 'Stand ' + list.generation} · {issues.length
            ? issues.length + ' Felder prüfen'
            : 'DE und EN vollständig'}
        </small>
        <div class="tools">
          <input
            type="search"
            aria-label="Website-Texte suchen"
            placeholder="Text oder Einsatzort suchen…"
            bind:value={q}
          />
          <select aria-label="Textfilter" bind:value={mode}>
            <option value="all">Alle Texte</option><option value="changed">Geändert</option><option
              value="missing"
            >
              Fehlend oder fehlerhaft
            </option>
          </select>
        </div>
      </section>
      {#if group === 'footer'}<article>
          <b>Links und externe Profile</b>
          <p>
            Beschriftungen, Reihenfolge und Ziele mit dem gemeinsamen Footer bearbeiten. Das Jahr wird
            automatisch ergänzt.
          </p>
          <a
            class="link"
            href={'/navigation?id=' + list.rows.find((x: Fields) => x.area === 'footer')?.id}
          >
            Footer in der Navigation öffnen ↗
          </a>
        </article>{/if}
      {#if !q && mode === 'all' && Object.keys(d.images).length}
        <article>
          <div class="between">
            <h2>Medien</h2>
            <div class="row">
              {#each locales as l}<button aria-pressed={lang === l} onclick={() => (lang = l)}>
                  {l.toUpperCase()}
                </button>{/each}
            </div>
          </div>
          <div class="pair">
            {#each Object.keys(d.images).sort().reverse() as key}
              <div class={['logo', { dark: key === 'logoDark' }]}>
                <Attachment
                  obj={d.images[key]}
                  field="src"
                  profile="image"
                  label={images[key]}
                  {lang}
                  optional={key === 'share'}
                  remember={() => {}}
                />
              </div>
            {/each}
          </div>
        </article>{/if}
      {#each matches as key (key)}
        {const rule = $derived(d.rules[key])}
        <article data-text={key}>
          <small>{rule.context}</small>
          <h3>{rule.label}</h3>
          <div class="pair">
            {#each locales as l}
              {const v = $derived(d.values[key][l])}
              <div>
                <label>
                  {l.toUpperCase()}
                  {#if key === 'seo.card'}<select bind:value={d.values[key][l]}>
                      <option value="summary">Klein</option><option value="summary_large_image">
                        Groß
                      </option>
                    </select>
                  {:else}<textarea
                      rows={v.length > 90 ? 4 : 2}
                      aria-invalid={!!error(key, l)}
                      bind:value={d.values[key][l]}></textarea>{/if}
                </label>
                {#if error(key, l)}<small class="bad">{error(key, l)}</small>
                {:else if rule.params.length}<p>{example(v)}</p>{/if}
                {#if active[l]?.[key] !== v}<small>Aktiv · {active[l]?.[key] ?? '–'}</small>{/if}
              </div>
            {/each}
          </div>
        </article>
      {:else}<p>Keine passenden Texte.</p>{/each}
    {/if}
  </main>
</div>
{#if review && current}<Review
    {list}
    {current}
    {lang}
    {preview}
    close={(reload) => {
      review = false;
      if (reload) void load(group);
    }}
  />{/if}

<style>
  .site {
    display: grid;
    grid-template-columns: clamp(240px, 22%, 330px) 1fr;
    height: calc(100dvh - 68px);
  }
  aside,
  main {
    overflow: auto;
    padding: 20px;
    min-width: 0;
  }
  aside {
    background: white;
    border-right: 1px solid var(--line);
  }
  .group {
    display: grid;
    gap: 6px;
    justify-content: start;
    text-align: left;
    width: 100%;
    margin-top: 8px;
    height: auto;
    padding: 14px;
  }
  button[aria-pressed='true'] {
    color: var(--teal);
    background: #def4ef;
    border-color: #96ccc2;
  }
  article,
  .actions {
    background: white;
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 20px;
    margin: 0 auto 12px;
    max-width: 1080px;
  }
  .actions {
    position: sticky;
    top: 0;
    z-index: 2;
    box-shadow: 0 6px 20px #1935510a;
  }
  h3,
  h1 {
    margin: 4px 0 10px;
  }
  .pair,
  .tools {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .tools {
    grid-template-columns: 1fr minmax(160px, 24%);
    margin-top: 12px;
  }
  .logo {
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .dark :global(img) {
    background: #193442;
    padding: 12px;
  }
  .logo :global(img) {
    object-fit: contain;
    height: 74px;
    width: 100%;
    max-height: 80px;
  }
  p,
  small {
    overflow-wrap: anywhere;
  }
  .bad {
    color: #a63d22;
  }
  @media (max-width: 900px) {
    .site {
      display: block;
      overflow: auto;
    }
    main,
    aside {
      overflow: visible;
      padding: 10px;
    }
    .actions {
      position: static;
    }
    .group {
      display: inline-grid;
      width: auto;
      padding: 8px;
    }
    .pair,
    .tools {
      grid-template-columns: 1fr;
    }
  }
</style>
