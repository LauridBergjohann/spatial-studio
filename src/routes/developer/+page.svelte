<script lang="ts">
  import JsonTree from '#lib/JsonTree.svelte';
  import { reflect } from '#lib/selection.js';
  import Nav from '#lib/Nav.svelte';
  import { onMount } from 'svelte';
  import { operations, requestPath } from '#lib/api-spec.js';

  import { siteParts, shellParts } from '#lib/site-query.js';
  import Copy from '@lucide/svelte/icons/copy';
  import Play from '@lucide/svelte/icons/play';
  import Download from '@lucide/svelte/icons/download';
  import type { PageData } from './$types';
  let { data }: { data: PageData } = $props();
  let current = $state('collections'),
    values = $state<Record<string, string>>({ locale: 'de' });
  let ready = $state(false),
    tree = $state(false);
  $effect(() => {
    if (!ready) return;
    const params: Record<string, string> = { operation: current };
    for (const f of op.inputs) if (values[f.name]) params[f.name] = values[f.name];
    if (tree) params.format = 'tree';
    reflect(params);
  });
  let result = $state(''),
    status = $state(0),
    time = $state(0),
    busy = $state(false),
    message = $state(''),
    origin = $state('');
  const op = $derived(operations.find((o) => o.id === current)!);
  const localized = $derived(data.entries.filter((row) => row.locale === values.locale));
  const types = $derived([...new Map(localized.map((row) => [row.typeId, row])).values()]);
  const items = $derived(localized.filter((row) => row.typeId === values.typeId));
  const path = $derived.by(() => {
    try {
      return requestPath(current, values);
    } catch {
      return '';
    }
  });
  const endpoint = $derived(origin + (path || '/api/v1' + op.route));
  const curl = $derived('curl -H "Authorization: Bearer $DELIVERY_KEY" "' + endpoint + '"');
  const detail = $derived(!!(values.path || values.model));
  const parts = $derived(values.include ? values.include.split(',') : []);
  const available = $derived(
    Object.entries(siteParts).filter(([id]) =>
      detail ? !['pages', 'models'].includes(id) : !['content', 'companion'].includes(id)
    )
  );
  const pages = $derived(data.pages.filter((p) => p.locale === values.locale));
  let bytes = $state(0),
    sectionIds = $state<string[]>([]),
    version = $state('');
  const basePart = $derived(detail ? 'content' : 'pages');
  function choose(parts: string[]) {
    if (!parts.includes('content')) values.section = '';
    change('include', parts.join(','));
  }
  function followUp() {
    const keep = parts.filter((k) => !shellParts.some((s) => s === k));
    values.shellVersion = version;
    choose(keep.length ? keep : [basePart]);
    void run();
  }
  function models() {
    select('site');
    values.include = 'models';
    void run();
  }
  type Block = { id: string; type: string; blocks?: { sections: Block[] }[] };
  function suggestions(rows: Block[]): string[] {
    return rows.flatMap((row) => [
      row.id,
      ...(row.type === 'grid' ? (row.blocks?.flatMap((block) => suggestions(block.sections)) ?? []) : [])
    ]);
  }
  function reset() {
    version = '';
    result = '';
    message = '';
    status = 0;
  }
  function select(id: string, p?: URLSearchParams) {
    reset();
    sectionIds = [];
    current = operations.some((o) => o.id === id) ? id : 'collections';
    const locale = p?.get('locale') === 'en' ? 'en' : p ? 'de' : values.locale;
    const typeId = p?.get('typeId') || values.typeId || types[0]?.typeId || '';
    values = {
      locale,
      namespace: locale,
      typeId,
      entryId: p?.get('entryId') || data.entries.find((x) => x.typeId === typeId)?.entryId || '',
      slug: data.posts.find((x) => x.locale === locale)?.slug ?? '',
      view: '',
      model: '',
      path: current === 'resolve' ? '/' : ''
    };
    for (const input of op.inputs) if (p?.has(input.name)) values[input.name] = p.get(input.name)!;
  }
  function change(key: string, v: string) {
    reset();
    values[key] = v;
    if (current === 'site') {
      if (['path', 'model', 'locale'].includes(key)) {
        sectionIds = [];
        values.section = '';
        if (key === 'locale') values.shellVersion = '';
        if ((key === 'path' || key === 'model') && v) {
          values[key === 'path' ? 'model' : 'path'] = '';
          values.view = '';
        }
        values.include = parts.filter((k) => available.some(([id]) => id === k)).join(',');
      }
      if (key === 'view' && v) values.shellVersion = '';
      if (key === 'section' && v && !parts.includes('content'))
        values.include = ['content', ...parts].join(',');
    }
    if (key === 'locale') {
      values.slug = data.posts.find((x) => x.locale === v)?.slug ?? '';
      if (['de', 'en'].includes(values.namespace)) values.namespace = v;
    }
    if (key === 'typeId') values.entryId = data.entries.find((x) => x.typeId === v)?.entryId ?? '';
  }
  async function run() {
    if (!path || busy) return;
    reset();
    busy = true;
    const t = performance.now();
    try {
      const r = await fetch('/developer/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operation: current, values })
      });
      time = Math.round(performance.now() - t);
      status = r.status;
      const response = await r.json();
      bytes = new TextEncoder().encode(JSON.stringify(response)).length;
      if (current === 'site' && r.ok) {
        version = response.shellVersion ?? '';
        if (!values.section && response.content?.sections)
          sectionIds = suggestions(response.content.sections);
      }
      result = JSON.stringify(response, null, 2);
    } catch {
      message = 'Verbindung oder Studio-Sitzung prüfen.';
    } finally {
      busy = false;
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      message = 'Kopiert';
    } catch {
      message = 'Bitte Text markieren und kopieren.';
    }
  }
  onMount(() => {
    origin = location.origin;
    const q = new URLSearchParams(location.search);
    select(q.get('operation') ?? 'collections', q);
    tree = q.get('format') === 'tree';
    ready = true;
    void run();
  });
</script>

<svelte:head><title>Developer · Spatial Studio</title></svelte:head>
<header class="topbar">
  <a href="/" class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</a><Nav
    area="developer"
  />
</header>
<main>
  <div class="top">
    <div>
      <small>Developer &nbsp; / &nbsp; API v1</small>
      <h1>Content Delivery API</h1>
      <p>Frage den veröffentlichten Stand ab. Der Leseschlüssel bleibt auf dem Server.</p>
    </div>
    <div class="links">
      <a class="link" href="/developer/openapi.json" target="_blank" rel="noopener">
        OpenAPI 3.1 ansehen ↗
      </a><a class="button" download="spatial-studio.openapi.json" href="/developer/openapi.json">
        <Download size={15} /> JSON
      </a>
    </div>
  </div>
  <div class="layout">
    <aside inert={busy}>
      {#each [...new Set(operations.map((o) => o.group))] as group}
        <h3>{group}</h3>
        {#each operations.filter((o) => o.group === group) as o}
          <button aria-pressed={o.id === current} onclick={() => select(o.id)}>
            <b>GET</b>{o.name}
          </button>
        {/each}
      {/each}
    </aside>
    <section>
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void run();
        }}
        inert={busy}
      >
        <h2>{op.name}</h2>
        <p>{op.help}</p>
        <div class="params">
          {#each op.inputs.filter((f) => f.name !== 'include' && (current !== 'site' || !((f.name === 'view' && detail) || (f.name === 'section' && !detail) || (f.name === 'shellVersion' && values.view)))) as f}
            <label>
              {f.label}{f.optional ? ' · optional' : ''}
              {#if f.options}
                <select value={values[f.name]} onchange={(e) => change(f.name, e.currentTarget.value)}>
                  {#if f.optional}<option value="">Standard</option>{/if}
                  {#each f.options as v}<option value={v}>{v}</option>{/each}
                </select>
              {:else if f.uuid}
                <select value={values[f.name]} onchange={(e) => change(f.name, e.currentTarget.value)}>
                  {#each f.name === 'typeId' ? types : items as row}<option
                      value={row[f.name as 'typeId' | 'entryId']}
                    >
                      {f.name === 'typeId' ? row.name : row.title} · {row[
                        f.name as 'typeId' | 'entryId'
                      ].slice(-6)}
                    </option>{:else}<option value="">Keine Freigabe</option>{/each}
                </select>
              {:else}
                <input
                  value={values[f.name] ?? ''}
                  placeholder={f.example ?? ''}
                  list={f.name === 'slug'
                    ? 'slugs'
                    : current === 'site' && ['model', 'path', 'section'].includes(f.name)
                      ? 'site-' + f.name
                      : undefined}
                  oninput={(e) => change(f.name, e.currentTarget.value)}
                />
              {/if}
            </label>
          {/each}
          {#if current === 'site'}
            <datalist id="site-path">
              {#each pages as p}<option value={p.path || '/'}>{p.title}</option>{/each}
            </datalist>
            <datalist id="site-model">
              {#each pages.filter((p) => p.model) as p}<option value={p.id}>{p.title}</option>{/each}
            </datalist>
            <datalist id="site-section">
              {#each sectionIds as id}<option value={id}></option>{/each}
            </datalist>
          {/if}
          <datalist id="slugs">
            {#each data.posts.filter((p) => p.locale === values.locale) as post}<option value={post.slug}
              ></option>{/each}
          </datalist>
        </div>
        {#if current === 'site'}
          <fieldset>
            <legend>Antwort auswählen <code>include</code></legend>
            <div class="presets">
              <button
                type="button"
                aria-pressed={!parts.length && !values.section && !values.shellVersion}
                onclick={() => {
                  values.shellVersion = '';
                  choose([]);
                }}
              >
                Vollständig
              </button>
              <button
                type="button"
                aria-pressed={parts.length === 1 &&
                  parts[0] === basePart &&
                  !values.shellVersion &&
                  !values.section}
                onclick={() => {
                  values.shellVersion = '';
                  choose([basePart]);
                }}
              >
                {detail ? 'Nur Inhalt' : 'Nur Seiten'}
              </button>
              {#if !values.view}
                <button
                  type="button"
                  aria-pressed={parts.length === 4 &&
                    parts.includes(basePart) &&
                    shellParts.every((k) => parts.includes(k)) &&
                    !values.shellVersion}
                  onclick={() => {
                    values.shellVersion = '';
                    choose([basePart, ...shellParts]);
                  }}
                >
                  Mit Website-Daten
                </button>
              {/if}
            </div>
            <div class="choices">
              {#each available as [key, title]}
                <label>
                  <input
                    type="checkbox"
                    checked={parts.includes(key)}
                    onchange={(e) =>
                      choose(e.currentTarget.checked ? [...parts, key] : parts.filter((k) => k !== key))}
                  />
                  {title} <code>{key}</code>
                </label>
              {/each}
            </div>
            {#if values.view}<small>
                Discovery ergänzt Suchtexte und liefert eine reduzierte Textauswahl.
              </small>
            {:else}
              <small>
                „Mit Website-Daten“ liefert eine Version für globale Texte, Navigation und Fußzeile.
                Teste danach die nächste Abfrage mit dieser Version.
              </small>
            {/if}
          </fieldset>
        {:else if current === 'collections'}
          <button type="button" class="link" onclick={models}>Veröffentlichte Modelle anzeigen →</button>
        {/if}
        {#if current === 'collections' && !types.length}<a class="link" href="/sammlungen/typen">
            Noch keine Einträge veröffentlicht. Zu den Sammlungstypen →
          </a>{/if}
        <div class="request">
          <b>GET</b><code>{endpoint}</code>
          <button
            type="button"
            title="URL kopieren"
            aria-label="URL kopieren"
            disabled={!path}
            onclick={() => copy(endpoint)}
          >
            <Copy size={15} />
          </button>
          <button class="primary" disabled={!path}>
            <Play size={14} />{busy ? 'Lädt …' : 'Abfragen'}
          </button>
        </div>
        <details>
          <summary>cURL für den Server</summary><code>{curl}</code><button
            type="button"
            class="link"
            disabled={!path}
            onclick={() => copy(curl)}
          >
            cURL kopieren
          </button>
        </details>
      </form>
      <div class="response" aria-busy={busy}>
        <div class="bar">
          <strong>Antwort</strong>
          {#if status}<span class={{ failure: status >= 400 }}>
              {status}
              {status === 200 ? 'OK' : ''}
            </span><small>{time} ms · {bytes.toLocaleString('de-DE')} Byte JSON</small>{/if}
          {#if version}<button class="link" disabled={busy} onclick={followUp}>
              Mit Version abfragen
            </button>{/if}
          <div class="formats" role="group" aria-label="Antwortansicht">
            <button aria-pressed={!tree} onclick={() => (tree = false)}>Raw JSON</button>
            <button aria-pressed={tree} onclick={() => (tree = true)}>JSON-Baum</button>
          </div>
          <button class="link" disabled={!result} onclick={() => copy(result)}>
            <Copy size={15} /> JSON kopieren
          </button>
        </div>
        <div class="report" role="status">{message}</div>
        {#if result}{#if tree}<div class="tree">
              <JsonTree value={JSON.parse(result)} />
            </div>{:else}<pre>{result}</pre>{/if}{:else}<p>
            {busy
              ? 'Frage Daten ab …'
              : path
                ? 'Mit „Abfragen“ sendest du eine Leseanfrage.'
                : 'Bitte Parameter prüfen oder zuerst einen Eintrag freigeben.'}
          </p>{/if}
      </div>
    </section>
  </div>
</main>

<style>
  main {
    max-width: 1450px;
    margin: 0 auto;
    padding: 32px 4vw;
  }
  .top,
  .bar,
  .request,
  .links {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }
  .top {
    justify-content: space-between;
    margin-bottom: 26px;
  }
  h1 {
    font-size: clamp(23px, 3vw, 31px);
    letter-spacing: -0.04em;
    margin: 4px 0;
  }
  h2 {
    font-size: 19px;
    margin-bottom: 5px;
  }
  p,
  small {
    color: var(--muted);
  }
  .top small,
  b {
    color: var(--teal);
    font-weight: 750;
  }
  .layout {
    display: grid;
    grid-template-columns: 255px minmax(0, 1fr);
    gap: 22px;
    align-items: start;
  }
  aside,
  form,
  .response {
    border: 1px solid var(--line);
    border-radius: 16px;
    background: white;
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  aside {
    padding: 10px 12px 24px;
  }
  aside button {
    border: 1px solid transparent;
    box-shadow: none;
    width: 100%;
    justify-content: start;
    padding: 11px 9px;
    margin: 2px 0;
    gap: 11px;
    font-size: 13px;
  }
  aside button[aria-pressed='true'] {
    border-color: #9ddcd5;
    background: var(--pale);
    color: #006762;
  }
  b {
    font:
      700 12px ui-monospace,
      monospace;
  }
  h3 {
    margin: 18px 10px 6px;
    font-size: 12px;
    color: var(--muted);
  }
  form {
    padding: 22px;
  }
  .params {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr));
    gap: 12px;
    margin: 19px 0;
  }
  fieldset {
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: 12px;
    margin: 0 0 16px;
    padding: 14px;
  }
  legend {
    font-weight: 700;
    padding: 0 6px;
  }
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 14px;
  }
  .presets button {
    font-size: 13px;
    padding: 6px 10px;
  }
  .presets button[aria-pressed='true'] {
    background: var(--pale);
    color: #006762;
    border-color: #9ddcd5;
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(255px, 100%), 1fr));
    gap: 10px 24px;
    margin-bottom: 12px;
  }
  .choices label {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) max-content;
    align-items: center;
    font-size: 13px;
    font-weight: 550;
    gap: 8px;
    cursor: pointer;
  }
  .choices input {
    margin: 0;
    accent-color: var(--teal);
    height: 16px;
    width: 16px;
  }
  fieldset code {
    color: var(--muted);
    font: 12px monospace;
    flex: 0 0 auto;
    min-width: 0;
  }
  .choices code {
    margin-left: auto;
  }
  .params label {
    justify-content: flex-end;
    min-width: 0;
  }
  .params input {
    width: 100%;
  }
  .request {
    background: var(--soft);
    border-radius: 10px;
    padding: 10px 12px;
    margin-top: 12px;
    gap: 10px;
  }
  code {
    overflow-wrap: anywhere;
    flex: 1;
    min-width: 100px;
    font-size: 13px;
  }
  details {
    margin-top: 16px;
  }
  summary {
    cursor: pointer;
    color: var(--teal);
    font-size: 13px;
    font-weight: 650;
  }
  details code {
    display: block;
    margin: 10px 0;
  }
  .response {
    margin-top: 18px;
  }
  .bar {
    padding: 14px 20px;
    gap: 10px;
  }
  .bar .link {
    margin-left: auto;
  }
  span {
    color: #006d65;
    background: var(--pale);
    border-radius: 7px;
    padding: 3px 7px;
    font: 700 12px monospace;
  }
  .failure {
    color: var(--red);
    background: #fff1f1;
  }
  .formats {
    display: flex;
    gap: 3px;
  }
  .formats button {
    min-height: 32px;
    font-size: 12px;
    padding: 4px 10px;
  }
  .formats button[aria-pressed='true'] {
    color: var(--teal);
    background: #def4f0;
    border-color: #75cec5;
  }
  .bar {
    flex-wrap: wrap;
  }
  pre,
  .tree {
    margin: 0;
    padding: 20px;
    max-height: 58vh;
    overflow: auto;
    tab-size: 2;
    background: #f7fafc;
    border-top: 1px solid var(--line);
    color: #1d384d;
    font:
      13px/1.65 Consolas,
      monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .tree {
    white-space: normal;
  }
  .report:not(:empty),
  .response p {
    padding: 0 20px 14px;
  }
  @media (max-width: 850px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    aside {
      display: flex;
      overflow: auto;
      padding: 6px;
      gap: 6px;
    }
    aside button {
      flex: none;
      width: auto;
    }
    aside h3 {
      display: none;
    }
    form {
      padding: 14px;
    }
    main {
      padding: 16px 3vw;
    }
    .request .primary {
      width: 100%;
    }
    .top {
      margin-bottom: 14px;
    }
  }
</style>
