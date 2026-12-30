<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { type Fields, type Locale, status } from './content.ts';
  import { href as path } from './routes.ts';
  import { request } from './structure.ts';
  import './desk.css';
  let {
    lang,
    own = '',
    value,
    menu = false,
    apply,
    close
  }: {
    lang: Locale;
    own?: string;
    value?: Fields;
    menu?: boolean;
    apply: (v: Fields) => void;
    close: () => void;
  } = $props();
  let dialog: HTMLDialogElement, search: HTMLInputElement;
  let list = $state<Fields>({ rows: [] }),
    query = $state(''),
    pasted = $state(''),
    external = $state(''),
    anchor = $state(''),
    params = $state(''),
    selected = $state(''),
    label = $state(''),
    auto = $state(true),
    error = $state(''),
    candidates = $state<string[]>([]);
  let rows: Fields[] = $derived(
      list.rows.filter((x: Fields) => !x.area && !x.group_id && !x.archived_at)
    ),
    target = $derived(rows.find((x) => x.id === selected));
  const title = (x: Fields) => x.title?.[lang] || 'Ohne Titel';
  let matches = $derived(
    rows.filter((x) =>
      candidates.length
        ? candidates.includes(x.id)
        : [
            x.id,
            x.source_key,
            x.title?.de,
            x.title?.en,
            x.share,
            ...['de', 'en'].map((l) => '/' + l + '/' + x.path?.[l])
          ]
            .join(' ')
            .toLowerCase()
            .includes(query.trim().toLowerCase())
    )
  );
  function use(link: any) {
    selected = link?.targetId ?? '';
    external = typeof link === 'string' ? link : '';
    anchor = link?.anchor ?? '';
    params = new URLSearchParams(link?.query ?? []).toString();
    if (external) auto = false;
    error = '';
    candidates = [];
  }
  async function resolve() {
    error = '';
    try {
      const result = await request('?' + new URLSearchParams({ url: pasted.trim(), own, lang }));
      if (result.candidates) {
        candidates = result.candidates;
        anchor = result.anchor;
        params = new URLSearchParams(result.query).toString();
        selected = '';
        external = '';
        error = 'Mehrere Entwürfe. Ziel auswählen.';
        return;
      }
      use(result.href);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  onMount(() => {
    const previous = document.activeElement;
    dialog.showModal();
    search.focus();
    request('')
      .then(async (data) => {
        list = data;
        const raw = value?.href;
        if (typeof raw === 'string' && raw) {
          pasted = raw;
          await resolve();
        } else if (raw) {
          const key = raw.pageId ?? raw.target;
          use(
            key
              ? {
                  targetId: rows.find((x) => x.source_key === key || x.id === key)?.id,
                  anchor: raw.sectionId ?? raw.anchor,
                  query: raw.query
                }
              : raw
          );
        }
        label = value?.text ?? '';
        auto = !external && (!label || value?.labelMode === 'auto');
      })
      .catch((e) => (error = e.message));
    return () => {
      if (previous instanceof HTMLElement) void tick().then(() => previous.focus());
    };
  });
  function commit() {
    if (!target && !external) {
      error = 'Ziel auswählen oder Adresse erkennen.';
      return;
    }
    if (!auto && !label.trim()) {
      error = 'Eigenen Text eingeben.';
      return;
    }
    const href = target
      ? {
          type: 'internal',
          targetId: target.id,
          ...(anchor ? { anchor } : {}),
          ...(params ? { query: [...new URLSearchParams(params)] } : {})
        }
      : external;
    apply({
      href,
      text: auto && target ? (menu ? '' : title(target)) : label,
      labelMode: auto ? 'auto' : 'custom'
    });
    close();
  }
</script>

<dialog
  class="sheet"
  bind:this={dialog}
  oncancel={(e) => {
    e.preventDefault();
    close();
  }}
>
  <div class="between">
    <h2>Link einfügen · {lang.toUpperCase()}</h2>
    <button onclick={close}>Abbrechen</button>
  </div>
  <label>
    Ziele suchen<input
      bind:this={search}
      bind:value={query}
      oninput={() => (candidates = [])}
      placeholder="Titel, ID, Slug oder Sprachpfad"
    />
  </label>
  <div class="hits">
    {#each matches.slice(0, 60) as x}
      <button
        aria-pressed={x.id === selected}
        onclick={() => {
          use({
            targetId: x.id,
            ...(candidates.length ? { anchor, query: [...new URLSearchParams(params)] } : {})
          });
        }}
      >
        <span>
          {title(x)} <small> · {x.template ?? x.kind} · {status(x.version, x.live)}</small>
        </span><small>{x.path ? path(lang, x.path[lang]) : 'Pfad offen'} · {x.source_key}</small>
      </button>
    {/each}
  </div>
  <small>{matches.length} Treffer{matches.length > 60 ? ' · Suche eingrenzen' : ''}</small>
  <div class="between">
    <input
      aria-label="Adresse einfügen"
      bind:value={pasted}
      oninput={() => {
        selected = '';
        candidates = [];
        external = '';
        error = '';
      }}
      placeholder="Adresse, /go/…, #Anker, E-Mail oder Telefon"
      onkeydown={(e) => {
        if (e.key === 'Enter') resolve();
      }}
    /><button onclick={resolve}>Erkennen</button>
  </div>
  {#if target}
    <strong>{title(target)} · {target.path ? path(lang, target.path[lang]) : 'Entwurf'}</strong>
    {#if target.published}<a
        class="link"
        href={list.site + path(lang, target.published[lang])}
        target="_blank"
        rel="noopener"
      >
        Aktive Seite ansehen ↗
      </a>{/if}
    <div class="pair">
      <label>
        Abschnitt<select bind:value={anchor}>
          <option value="">Seitenanfang</option>{#each target.anchors as a}<option>{a}</option>{/each}
        </select>
      </label>
      <label>Query-Parameter<input bind:value={params} placeholder="a=1&a=2" /></label>
    </div>
  {:else if external}<strong>{external}</strong>{/if}
  <div class="pair">
    <label>
      Beschriftung<select bind:value={auto} disabled={!!external}>
        <option value={true}>{menu ? 'Navigationstitel' : 'Aktueller Seitentitel'}</option><option
          value={false}
        >
          Eigener Text
        </option>
      </select>
    </label>
    {#if !auto}<label>Linktext<input bind:value={label} /></label>{/if}
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  <button class="primary" onclick={commit} disabled={!target && !external}>Link übernehmen</button>
</dialog>

<style>
  dialog.sheet {
    max-width: 660px;
    gap: 12px;
  }
  .between > input {
    flex: 1;
    min-width: 0;
  }
  .between > button {
    flex-shrink: 0;
  }
  .hits {
    max-height: 23vh;
    overflow: auto;
    min-height: 110px;
  }
  .hits button {
    display: grid;
    justify-content: stretch;
    gap: 2px;
    text-align: left;
    width: 100%;
    border: 0;
    box-shadow: none;
  }
  .hits button[aria-pressed='true'] {
    background: var(--pale);
  }
  .hits small {
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
  }
</style>
