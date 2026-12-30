<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { localize, type Fields, type Locale } from './content.ts';
  import { seed } from './catalogue.ts';
  import { clone } from './document.ts';
  import { sectionKeys } from './section-keys.ts';
  import { move } from './editor.ts';
  let {
    obj,
    field,
    kind,
    label,
    lang,
    remember,
    children,
    caption,
    create
  }: {
    obj: Fields;
    field: string;
    kind: string;
    label: string;
    lang: Locale;
    remember: () => void;
    children: Snippet<[Fields, number]>;
    caption?: (r: Fields) => string;
    create?: () => Fields;
  } = $props();
  let localized = $derived(!!obj[field] && !Array.isArray(obj[field]) && typeof obj[field] === 'object'),
    host = $derived(localized ? obj[field] : obj),
    key = $derived(localized ? lang : field);
  let rows: Fields[] = $derived(host[key] ?? []),
    active = $state(0),
    search = $state(''),
    node: HTMLDivElement;
  function name(row: Fields, i: number) {
    if (caption) return caption(row);
    const a = localize(row, lang);
    return [
      a.date ?? a.start,
      a.title || a.headline || a.label || a.name || a.language || a.id || label + ' ' + (i + 1)
    ]
      .filter((x) => x != null)
      .join(' · ');
  }
  function visible(row: Fields, i: number) {
    return (
      !search ||
      [
        name(row, i),
        row.id,
        JSON.stringify(row.tags),
        JSON.stringify(row.description),
        JSON.stringify(row.events)
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  }
  async function focus(i: number) {
    active = i;
    await tick();
    node.querySelector<HTMLElement>('[data-row="' + i + '"]')?.focus();
  }
  function add(copy?: Fields) {
    remember();
    const next = copy ? clone(copy) : (create?.() ?? seed(kind));
    if (copy) next._key = crypto.randomUUID();
    if (copy && next.id) next.id = 'item-' + crypto.randomUUID();
    if (copy && next.itemKey) next.itemKey = next.id;
    if (copy && kind === 'category') for (const e of next.events) e.id = 'event-' + crypto.randomUUID();
    sectionKeys([next], true);
    search = '';
    host[key] = [...rows, next];
    void focus(rows.length - 1);
  }
  function shift(i: number, by: number) {
    remember();
    move(rows, i, i + by);
    void focus(i + by);
  }
  function remove(i: number) {
    const first = obj.initialItemKey && (rows[i].itemKey ?? rows[i].id) === obj.initialItemKey;
    if (
      !confirm(
        (first ? 'Die Anfangskarte wird zurückgesetzt. ' : '') +
          label +
          ' entfernen? ' +
          (localized ? lang.toUpperCase() : 'DE und EN')
      )
    )
      return;
    remember();
    if (first) delete obj.initialItemKey;
    rows.splice(i, 1);
    if (!rows.length && !localized && ['actions', 'captions'].includes(field)) delete host[key];
    void focus(Math.min(i, rows.length - 1));
  }
</script>

<div bind:this={node} class="inventory">
  <div class="between">
    <strong>{label} · {rows.length}</strong><button onclick={() => add()}>+ {label}</button>
  </div>
  <small>Reihenfolge · {localized ? lang.toUpperCase() : 'DE und EN'}</small>
  {#if rows.length > 4 || kind === 'event' || kind === 'category'}<input
      type="search"
      aria-label={label + ' filtern'}
      placeholder="Einträge filtern…"
      bind:value={search}
    />{/if}
  <div class="rail">
    {#each rows as row, i (row)}
      {#if visible(row, i)}
        <button class="entry-row" data-row={i} aria-pressed={i === active} onclick={() => (active = i)}>
          <span>{i + 1}</span><b>{name(row, i)}</b>
          {#if kind === 'chapter' && (i === 0 ? row.start !== 0 : row.start <= rows[i - 1].start)}<small>
              Startzeit prüfen
            </small>
          {:else if kind === 'category'}<small>{row.events?.length}</small>
          {:else if kind === 'page' && localize(row.src, lang)?.startsWith('/private/')}<img
              width="34"
              height="38"
              alt=""
              loading="lazy"
              src={localize(row.src, lang).replace('/private/', '/thumb/')}
            />{/if}
        </button>
      {/if}
    {/each}
  </div>
  {#if rows[active]}
    {const current = $derived(rows[active])}
    <div class="rowtools">
      <button disabled={active < 1} aria-label={label + ' nach oben'} onclick={() => shift(active, -1)}>
        ↑
      </button>
      <button
        disabled={active >= rows.length - 1}
        aria-label={label + ' nach unten'}
        onclick={() => shift(active, 1)}
      >
        ↓
      </button>
      {#if kind !== 'gridBlock'}<button onclick={() => add(current)}>Kopie</button>{/if}
      <button onclick={() => remove(active)}>{label} entfernen</button>
    </div>
    {#key current}{@render children(current, active)}{/key}
  {/if}
</div>

<style>
  .inventory {
    display: grid;
    gap: 9px;
    min-width: 0;
    padding: 12px clamp(6px, 1vw, 14px);
    border-radius: 12px;
    background: #f7f9fc;
    border: 1px solid var(--line);
  }
  .inventory :global(.inventory) {
    background: white;
  }
  .rail {
    display: grid;
    max-height: 218px;
    overflow: auto;
    gap: 3px;
    padding: 3px;
    scroll-padding: 4px;
    min-width: 0;
  }
  .entry-row {
    display: flex;
    gap: 9px;
    justify-content: flex-start;
    align-items: center;
    height: auto;
    min-width: 0;
    white-space: normal;
    text-align: left;
    box-shadow: none;
    padding: 7px;
  }
  .entry-row[aria-pressed='true'] {
    background: #e2f5f4;
    border-color: #76b9b3;
    color: #085b57;
  }
  .entry-row span {
    color: #597181;
    font-size: 12px;
  }
  .entry-row b {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 580;
  }
  .entry-row img {
    object-fit: contain;
  }
  .rowtools {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .rowtools button {
    font-size: 12px;
    padding: 6px 9px;
  }
</style>
