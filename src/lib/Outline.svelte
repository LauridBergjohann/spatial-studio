<script lang="ts">
  import type { Section, Locale } from './content.ts';
  import { localize } from './content.ts';
  import { entry } from './catalogue.ts';
  import { title, label } from './editor.ts';
  let {
    rows,
    selected,
    lang,
    choose
  }: { rows: Section[]; selected: string; lang: Locale; choose: (id: string, nested?: string) => void } =
    $props();
  let query = $state('');
  function matches(s: Section): boolean {
    return (
      [s.id, s.type, label(s), title(s, 'de'), title(s, 'en')]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()) ||
      (s.type === 'grid' && s.blocks?.some((b: Section) => b.sections.some(matches)))
    );
  }
</script>

<div class="contents">
  <label>
    Gliederung · {rows.length}<input
      type="search"
      placeholder="Titel, Typ oder Anker"
      bind:value={query}
    />
  </label>
  {#each rows as row, i (row)}
    {#if matches(row)}
      <button
        class={['tree-row', 'plain', { active: row.id === selected }]}
        aria-pressed={selected === row.id}
        onclick={() => choose(row.id)}
      >
        <span class="number">{i + 1}</span><span class="glyph">{entry(row.type)?.symbol ?? '?'}</span>
        <span>
          <b>{title(row, lang)}</b><small>
            {label(row)} · {['de', 'en'].filter((l) => localize(row.title, l as Locale)).join(' / ') ||
              'Titel fehlt'}
          </small><small>#{row.id}</small>
        </span>
      </button>
      {#if row.type === 'grid'}<details open={!!query}>
          <summary>Blöcke · {row.blocks?.length ?? 0}</summary>
          {#each row.blocks ?? [] as part}<small>{part.id}</small>{#each part.sections as child}<button
                class="child"
                onclick={() => choose(row.id, child.id)}
              >
                {title(child, lang)} · {label(child)}
              </button>{/each}{/each}
        </details>{/if}
    {/if}
  {/each}
</div>

<style>
  .contents {
    width: 100%;
    min-width: 0;
    display: grid;
    gap: 4px;
    overflow: auto;
    padding: 4px 2px;
  }
  .contents label {
    display: grid;
    gap: 8px;
    margin: 6px 0;
    font-weight: 650;
    font-size: 12px;
  }
  input {
    min-width: 0;
    width: 100%;
  }
  .contents .tree-row {
    display: grid;
    align-items: center;
    grid-template-columns: 20px 22px minmax(0, 1fr);
    gap: 5px;
    height: auto;
    justify-content: start;
    padding: 9px 6px;
    width: 100%;
    border: 1px solid transparent;
    text-align: left;
    box-shadow: none;
    background: transparent;
    white-space: normal;
  }
  .contents .tree-row:hover {
    background: #f2f6f9;
  }
  .contents .tree-row.active {
    border-color: #b9dbe5;
    background: #e5f4f9;
    color: #125777;
  }
  b,
  small {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  small,
  .number {
    font-size: 11px;
    color: #526476;
  }
  .glyph {
    font-size: 17px;
  }
  details {
    padding-left: 12px;
  }
  .child {
    display: block;
    white-space: normal;
    text-align: left;
    width: 100%;
    margin: 4px 0;
  }
</style>
